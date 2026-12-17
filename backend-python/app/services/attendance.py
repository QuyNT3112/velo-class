from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.attendance import AttendanceLog, ClassSession, ClassSessionStatus
from app.models.classroom import Classroom, Enrollment
from app.models.user import User
from app.schemas.attendance import (
    AttendanceIntervalResponse,
    ClassSessionAttendanceResponse,
    ClassroomAttendanceOverviewResponse,
    SessionStudentAttendance,
    StudentAttendanceSummary,
)

ATTENDANCE_THRESHOLD_RATIO = 0.70


def _ensure_utc(dt: datetime) -> datetime:
    """Attach UTC timezone if SQLite returns a naive datetime."""
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _seconds_between(start: datetime, end: datetime) -> int:
    return max(0, int((_ensure_utc(end) - _ensure_utc(start)).total_seconds()))


async def _get_active_session(db: AsyncSession, classroom_id: str) -> Optional[ClassSession]:
    res = await db.execute(
        select(ClassSession)
        .where(
            ClassSession.classroom_id == classroom_id,
            ClassSession.status == ClassSessionStatus.ACTIVE,
        )
        .order_by(desc(ClassSession.started_at))
        .limit(1)
    )
    return res.scalar_one_or_none()


async def record_user_enter(
    db: AsyncSession,
    classroom_id: str,
    user_id: str,
    role: str,
    at_time: Optional[datetime] = None,
) -> Tuple[Optional[ClassSession], str]:
    """Record an instructor starting/joining a live session or a student joining."""
    now = _ensure_utc(at_time or datetime.now(timezone.utc))

    cls_res = await db.execute(select(Classroom).where(Classroom.id == classroom_id))
    classroom = cls_res.scalar_one_or_none()
    if not classroom:
        return None, "classroom_not_found"

    active_session = await _get_active_session(db, classroom_id)

    if role == "INSTRUCTOR" and classroom.instructor_id == user_id:
        if not active_session:
            active_session = ClassSession(
                classroom_id=classroom_id,
                instructor_id=user_id,
                started_at=now,
                status=ClassSessionStatus.ACTIVE,
            )
            db.add(active_session)
            await db.commit()
            await db.refresh(active_session)
            return active_session, "session_started"
        return active_session, "session_already_active"

    if role == "STUDENT":
        if not active_session:
            return None, "no_active_session"

        open_log_res = await db.execute(
            select(AttendanceLog).where(
                AttendanceLog.session_id == active_session.id,
                AttendanceLog.student_id == user_id,
                AttendanceLog.left_at.is_(None),
            )
        )
        if open_log_res.scalar_one_or_none():
            return active_session, "already_checked_in"

        log = AttendanceLog(
            session_id=active_session.id,
            classroom_id=classroom_id,
            student_id=user_id,
            joined_at=now,
        )
        db.add(log)
        await db.commit()
        return active_session, "student_checked_in"

    return active_session, "ignored"


async def record_user_exit(
    db: AsyncSession,
    classroom_id: str,
    user_id: str,
    role: str,
    at_time: Optional[datetime] = None,
) -> Tuple[Optional[ClassSession], str]:
    """Record an instructor ending a live session or a student leaving."""
    now = _ensure_utc(at_time or datetime.now(timezone.utc))

    cls_res = await db.execute(select(Classroom).where(Classroom.id == classroom_id))
    classroom = cls_res.scalar_one_or_none()
    if not classroom:
        return None, "classroom_not_found"

    active_session = await _get_active_session(db, classroom_id)
    if not active_session:
        return None, "no_active_session"

    if role == "INSTRUCTOR" and classroom.instructor_id == user_id:
        active_session.ended_at = now
        active_session.duration_seconds = _seconds_between(active_session.started_at, now)
        active_session.status = ClassSessionStatus.ENDED

        open_logs_res = await db.execute(
            select(AttendanceLog).where(
                AttendanceLog.session_id == active_session.id,
                AttendanceLog.left_at.is_(None),
            )
        )
        for log in open_logs_res.scalars().all():
            log.left_at = now
            log.duration_seconds = _seconds_between(log.joined_at, now)

        await db.commit()
        await db.refresh(active_session)
        return active_session, "session_ended"

    if role == "STUDENT":
        open_logs_res = await db.execute(
            select(AttendanceLog).where(
                AttendanceLog.session_id == active_session.id,
                AttendanceLog.student_id == user_id,
                AttendanceLog.left_at.is_(None),
            )
        )
        open_logs = open_logs_res.scalars().all()
        if not open_logs:
            return active_session, "no_open_log"

        for log in open_logs:
            log.left_at = now
            log.duration_seconds = _seconds_between(log.joined_at, now)

        await db.commit()
        return active_session, "student_checked_out"

    return active_session, "ignored"


async def get_classroom_attendance_overview(
    db: AsyncSession,
    classroom_id: str,
) -> ClassroomAttendanceOverviewResponse:
    """Compute per-session logs and cumulative >70% attendance counts for a classroom."""
    now = datetime.now(timezone.utc)

    sessions_res = await db.execute(
        select(ClassSession)
        .where(ClassSession.classroom_id == classroom_id)
        .order_by(desc(ClassSession.started_at))
    )
    sessions = sessions_res.scalars().all()

    logs_res = await db.execute(
        select(AttendanceLog)
        .where(AttendanceLog.classroom_id == classroom_id)
        .order_by(AttendanceLog.joined_at.asc())
    )
    all_logs = logs_res.scalars().all()

    enroll_res = await db.execute(
        select(Enrollment.student_id).where(Enrollment.classroom_id == classroom_id)
    )
    enrolled_ids = {row[0] for row in enroll_res.all()}
    logged_ids = {log.student_id for log in all_logs}
    all_student_ids = enrolled_ids | logged_ids

    users_by_id: Dict[str, User] = {}
    if all_student_ids:
        users_res = await db.execute(select(User).where(User.id.in_(all_student_ids)))
        users_by_id = {u.id: u for u in users_res.scalars().all()}

    logs_by_session: Dict[str, List[AttendanceLog]] = defaultdict(list)
    for log in all_logs:
        logs_by_session[log.session_id].append(log)

    attended_sessions_count: Dict[str, int] = defaultdict(int)
    total_attended_seconds_by_student: Dict[str, int] = defaultdict(int)
    latest_joined_by_student: Dict[str, Optional[datetime]] = {}
    latest_left_by_student: Dict[str, Optional[datetime]] = {}

    session_responses: List[ClassSessionAttendanceResponse] = []
    total_ended_sessions = 0

    for sess in sessions:
        if sess.status == ClassSessionStatus.ENDED:
            total_ended_sessions += 1
            effective_duration = sess.duration_seconds
        else:
            effective_duration = _seconds_between(sess.started_at, now)

        sess_logs_by_student: Dict[str, List[AttendanceLog]] = defaultdict(list)
        for log in logs_by_session.get(sess.id, []):
            sess_logs_by_student[log.student_id].append(log)

        student_entries: List[SessionStudentAttendance] = []
        for student_id, st_logs in sess_logs_by_student.items():
            user = users_by_id.get(student_id)
            student_name = user.full_name if user else "Unknown Student"
            student_email = user.email if user else ""

            intervals: List[AttendanceIntervalResponse] = []
            raw_attended = 0
            for lg in st_logs:
                dur = lg.duration_seconds if lg.left_at is not None else _seconds_between(lg.joined_at, now)
                raw_attended += dur
                intervals.append(
                    AttendanceIntervalResponse(
                        id=lg.id,
                        joined_at=_ensure_utc(lg.joined_at),
                        left_at=_ensure_utc(lg.left_at) if lg.left_at else None,
                        duration_seconds=dur,
                    )
                )

                j_utc = _ensure_utc(lg.joined_at)
                prev_j = latest_joined_by_student.get(student_id)
                if prev_j is None or j_utc > prev_j:
                    latest_joined_by_student[student_id] = j_utc

                if lg.left_at is not None:
                    l_utc = _ensure_utc(lg.left_at)
                    prev_l = latest_left_by_student.get(student_id)
                    if prev_l is None or l_utc > prev_l:
                        latest_left_by_student[student_id] = l_utc

            attended_seconds = min(raw_attended, effective_duration) if effective_duration > 0 else raw_attended
            total_attended_seconds_by_student[student_id] += attended_seconds

            ratio = (attended_seconds / effective_duration) if effective_duration > 0 else 0.0
            percentage = round(ratio * 100.0, 1)
            is_present = (
                sess.status == ClassSessionStatus.ENDED
                and effective_duration > 0
                and ratio > ATTENDANCE_THRESHOLD_RATIO
            )
            if is_present:
                attended_sessions_count[student_id] += 1

            first_joined = _ensure_utc(st_logs[0].joined_at)
            last_left = _ensure_utc(st_logs[-1].left_at) if st_logs[-1].left_at else None

            student_entries.append(
                SessionStudentAttendance(
                    student_id=student_id,
                    student_name=student_name,
                    student_email=student_email,
                    first_joined_at=first_joined,
                    last_left_at=last_left,
                    attended_seconds=attended_seconds,
                    attendance_percentage=percentage,
                    is_present=is_present,
                    logs=intervals,
                )
            )

        student_entries.sort(key=lambda s: (-s.attendance_percentage, s.student_name.lower()))

        session_responses.append(
            ClassSessionAttendanceResponse(
                id=sess.id,
                classroom_id=sess.classroom_id,
                instructor_id=sess.instructor_id,
                started_at=_ensure_utc(sess.started_at),
                ended_at=_ensure_utc(sess.ended_at) if sess.ended_at else None,
                duration_seconds=effective_duration,
                status=sess.status.value,
                students=student_entries,
            )
        )

    summary_list: List[StudentAttendanceSummary] = []
    for student_id in all_student_ids:
        user = users_by_id.get(student_id)
        if not user:
            continue
        summary_list.append(
            StudentAttendanceSummary(
                student_id=student_id,
                student_name=user.full_name,
                student_email=user.email,
                attended_sessions_count=attended_sessions_count[student_id],
                total_ended_sessions=total_ended_sessions,
                total_attended_seconds=total_attended_seconds_by_student[student_id],
                latest_joined_at=latest_joined_by_student.get(student_id),
                latest_left_at=latest_left_by_student.get(student_id),
            )
        )

    summary_list.sort(key=lambda s: (-s.attended_sessions_count, s.student_name.lower()))

    return ClassroomAttendanceOverviewResponse(
        classroom_id=classroom_id,
        threshold_percentage=round(ATTENDANCE_THRESHOLD_RATIO * 100.0, 1),
        total_sessions=len(sessions),
        total_ended_sessions=total_ended_sessions,
        student_summary=summary_list,
        sessions=session_responses,
    )
