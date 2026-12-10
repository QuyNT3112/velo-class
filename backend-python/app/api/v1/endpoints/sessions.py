from typing import List
from fastapi import APIRouter, Depends, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.deps import get_current_user, require_instructor
from app.core.database import get_db
from app.models.quiz import SessionArchive
from app.models.user import User
from app.schemas.quiz import SessionArchiveCreateRequest, SessionArchiveResponse

router = APIRouter(prefix="/sessions", tags=["Sessions"])


@router.post("/classroom/{classroom_id}", response_model=SessionArchiveResponse, status_code=status.HTTP_201_CREATED)
async def create_session_archive(
    classroom_id: str,
    payload: SessionArchiveCreateRequest,
    _: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> SessionArchiveResponse:
    """Store a recorded class session and its automated summary."""
    archive = SessionArchive(
        classroom_id=classroom_id,
        title=payload.title,
        recording_url=payload.recording_url,
        summary_markdown=payload.summary_markdown,
        attendance_count=payload.attendance_count,
        duration_seconds=payload.duration_seconds,
    )
    db.add(archive)
    await db.commit()
    await db.refresh(archive)
    return SessionArchiveResponse.model_validate(archive)


@router.get("/classroom/{classroom_id}", response_model=List[SessionArchiveResponse])
async def list_session_archives(
    classroom_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[SessionArchiveResponse]:
    """List recorded sessions and summaries for a classroom."""
    res = await db.execute(
        select(SessionArchive)
        .where(SessionArchive.classroom_id == classroom_id)
        .order_by(desc(SessionArchive.created_at))
    )
    return [SessionArchiveResponse.model_validate(s) for s in res.scalars().all()]
