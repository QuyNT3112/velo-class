import secrets
from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.deps import get_current_user, require_instructor
from app.core.config import get_settings
from app.core.database import get_db
from app.models.classroom import Classroom
from app.models.user import User
from app.schemas.attendance import (
    AttendanceActionResponse,
    AttendanceInternalEventRequest,
    ClassroomAttendanceOverviewResponse,
)
from app.services.attendance import (
    get_classroom_attendance_overview,
    record_user_enter,
    record_user_exit,
)

router = APIRouter(prefix="/attendance", tags=["Attendance"])
settings = get_settings()


@router.post("/classroom/{classroom_id}/enter", response_model=AttendanceActionResponse)
async def enter_classroom_session(
    classroom_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttendanceActionResponse:
    """Record the authenticated user entering a live classroom session."""
    session, action_status = await record_user_enter(
        db=db,
        classroom_id=classroom_id,
        user_id=current_user.id,
        role=current_user.role.value,
    )
    if action_status == "classroom_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom not found")
    return AttendanceActionResponse(
        status=action_status,
        session_id=session.id if session else None,
        session_status=session.status.value if session else None,
    )


@router.post("/classroom/{classroom_id}/exit", response_model=AttendanceActionResponse)
async def exit_classroom_session(
    classroom_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AttendanceActionResponse:
    """Record the authenticated user leaving a live classroom session."""
    session, action_status = await record_user_exit(
        db=db,
        classroom_id=classroom_id,
        user_id=current_user.id,
        role=current_user.role.value,
    )
    if action_status == "classroom_not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom not found")
    return AttendanceActionResponse(
        status=action_status,
        session_id=session.id if session else None,
        session_status=session.status.value if session else None,
    )


@router.post("/internal/event", response_model=AttendanceActionResponse)
async def handle_internal_attendance_event(
    payload: AttendanceInternalEventRequest,
    x_internal_secret: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> AttendanceActionResponse:
    """Internal webhook called by Node.js realtime server on Socket.io join/disconnect."""
    if not x_internal_secret or not secrets.compare_digest(x_internal_secret, settings.JWT_SECRET_KEY):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid internal secret")

    if payload.action == "join":
        session, action_status = await record_user_enter(
            db=db,
            classroom_id=payload.classroom_id,
            user_id=payload.user_id,
            role=payload.role,
            at_time=payload.timestamp,
        )
    else:
        session, action_status = await record_user_exit(
            db=db,
            classroom_id=payload.classroom_id,
            user_id=payload.user_id,
            role=payload.role,
            at_time=payload.timestamp,
        )

    return AttendanceActionResponse(
        status=action_status,
        session_id=session.id if session else None,
        session_status=session.status.value if session else None,
    )


@router.get("/classroom/{classroom_id}", response_model=ClassroomAttendanceOverviewResponse)
async def get_classroom_attendance(
    classroom_id: str,
    instructor: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> ClassroomAttendanceOverviewResponse:
    """Return attendance logs and cumulative >70% session counts (class instructor only)."""
    res = await db.execute(select(Classroom).where(Classroom.id == classroom_id))
    classroom = res.scalar_one_or_none()
    if not classroom:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom not found")
    if classroom.instructor_id != instructor.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the classroom's instructor can view attendance records",
        )
    return await get_classroom_attendance_overview(db=db, classroom_id=classroom_id)
