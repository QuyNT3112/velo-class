import os
from pathlib import Path
from typing import List
import duckdb
from fastapi import APIRouter, Depends
from app.api.deps import get_current_user
from app.models.user import User
from app.schemas.analytics import (
    AtRiskStudentAlert,
    ClassAnalyticsResponse,
    EngagementBucket,
    QuizItemMetric,
)

router = APIRouter(prefix="/analytics", tags=["Analytics"])


def _get_duckdb_path() -> Path:
    default_db = Path(__file__).resolve().parents[5] / "data_lake" / "veloclass_lakehouse.duckdb"
    return Path(os.getenv("VELOCLASS_DUCKDB_PATH", str(default_db)))


@router.get("/class/{class_id}", response_model=ClassAnalyticsResponse)
async def get_class_analytics(
    class_id: str,
    _: User = Depends(get_current_user),
) -> ClassAnalyticsResponse:
    """
    Query Gold Lakehouse tables in DuckDB to return:
      1. 5-minute Engagement Timeline
      2. Quiz Item Analysis (accuracy vs avg time spent)
      3. At-Risk Student Alerts
    """
    db_path = _get_duckdb_path()
    if not db_path.exists():
        return ClassAnalyticsResponse(
            class_id=class_id,
            total_sessions=0,
            avg_engagement_score=0.0,
            engagement_timeline=[],
            quiz_item_analysis=[],
            at_risk_students=[],
        )

    conn = duckdb.connect(str(db_path), read_only=True)
    try:
        # 1. Summary stats
        summary_row = conn.execute(
            """
            select
                count(*) as total_sessions,
                coalesce(round(avg(engagement_score), 2), 0.0) as avg_engagement
            from main_gold.fact_attendance_sessions
            where class_id = ?
            """,
            [class_id],
        ).fetchone()
        total_sessions = int(summary_row[0]) if summary_row else 0
        avg_engagement = float(summary_row[1]) if summary_row else 0.0

        # 2. 5-minute Engagement Timeline
        timeline_rows = conn.execute(
            """
            select
                strftime(time_bucket(interval '5 minutes', event_ts), '%Y-%m-%d %H:%M') as bucket_start,
                count(*) as active_interactions,
                count(distinct user_id) as unique_users
            from main_silver.stg_classroom_events
            where class_id = ?
            group by 1
            order by 1 asc
            limit 48
            """,
            [class_id],
        ).fetchall()
        engagement_timeline: List[EngagementBucket] = [
            EngagementBucket(
                bucket_start=str(r[0]),
                active_interactions=int(r[1]),
                unique_users=int(r[2]),
            )
            for r in timeline_rows
        ]

        # 3. Quiz Item Analysis
        quiz_rows = conn.execute(
            """
            select
                f.quiz_id,
                coalesce(q.quiz_title, 'Quiz') as quiz_title,
                f.question_id,
                min(f.order_index) as order_index,
                round(avg(case when f.is_correct then 1.0 else 0.0 end) * 100.0, 1) as accuracy_rate,
                round(avg(f.time_taken_seconds), 1) as avg_time_seconds,
                round(max(f.question_difficulty_index), 3) as difficulty_index,
                count(*) as attempts
            from main_gold.fact_quiz_responses f
            left join main_gold.dim_quizzes q on q.quiz_id = f.quiz_id
            where f.class_id = ?
            group by f.quiz_id, q.quiz_title, f.question_id
            order by f.quiz_id, order_index
            """,
            [class_id],
        ).fetchall()
        quiz_item_analysis: List[QuizItemMetric] = [
            QuizItemMetric(
                quiz_id=str(r[0]),
                quiz_title=str(r[1]),
                question_id=str(r[2]),
                order_index=int(r[3]),
                accuracy_rate=float(r[4]),
                avg_time_seconds=float(r[5]),
                difficulty_index=float(r[6]),
                attempts=int(r[7]),
            )
            for r in quiz_rows
        ]

        # 4. At-Risk Student Alerts (low attendance < 15 mins OR quiz accuracy < 50%)
        risk_rows = conn.execute(
            """
            with stu_att as (
                select
                    f.user_id,
                    coalesce(u.full_name, f.user_id) as full_name,
                    round(avg(f.active_minutes), 1) as avg_active_minutes,
                    round(avg(f.engagement_score), 1) as engagement_score
                from main_gold.fact_attendance_sessions f
                left join main_gold.dim_users u on u.user_id = f.user_id
                where f.class_id = ? and coalesce(u.user_role, 'STUDENT') = 'STUDENT'
                group by f.user_id, u.full_name
            ),
            stu_quiz as (
                select
                    user_id,
                    round(avg(case when is_correct then 1.0 else 0.0 end) * 100.0, 1) as avg_quiz_accuracy
                from main_gold.fact_quiz_responses
                where class_id = ?
                group by user_id
            )
            select
                a.user_id,
                a.full_name,
                a.avg_active_minutes,
                coalesce(q.avg_quiz_accuracy, 0.0) as avg_quiz_accuracy,
                a.engagement_score
            from stu_att a
            left join stu_quiz q on q.user_id = a.user_id
            where a.avg_active_minutes < 15.0 or coalesce(q.avg_quiz_accuracy, 100.0) < 50.0
            order by avg_quiz_accuracy asc, a.engagement_score asc
            limit 20
            """,
            [class_id, class_id],
        ).fetchall()

        at_risk_students: List[AtRiskStudentAlert] = []
        for r in risk_rows:
            mins = float(r[2])
            acc = float(r[3])
            reasons = []
            if mins < 15.0:
                reasons.append(f"Low attendance ({mins}m)")
            if acc < 50.0:
                reasons.append(f"Low quiz accuracy ({acc}%)")
            at_risk_students.append(
                AtRiskStudentAlert(
                    user_id=str(r[0]),
                    full_name=str(r[1]),
                    avg_active_minutes=mins,
                    avg_quiz_accuracy=acc,
                    engagement_score=float(r[4]),
                    risk_reason=" & ".join(reasons) if reasons else "Low engagement",
                )
            )

        return ClassAnalyticsResponse(
            class_id=class_id,
            total_sessions=total_sessions,
            avg_engagement_score=avg_engagement,
            engagement_timeline=engagement_timeline,
            quiz_item_analysis=quiz_item_analysis,
            at_risk_students=at_risk_students,
        )
    finally:
        conn.close()
