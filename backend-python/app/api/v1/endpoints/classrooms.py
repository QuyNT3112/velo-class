from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.deps import get_current_user, require_instructor
from app.core.database import get_db
from app.models.classroom import Classroom, Enrollment
from app.models.user import User, UserRole
from app.schemas.classroom import ClassroomCreateRequest, ClassroomJoinRequest, ClassroomResponse

router = APIRouter(prefix="/classrooms", tags=["Classrooms"])


@router.post("", response_model=ClassroomResponse, status_code=status.HTTP_201_CREATED)
async def create_classroom(
    payload: ClassroomCreateRequest,
    instructor: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> ClassroomResponse:
    """Create a new classroom with an auto-generated invite code (Instructor only)."""
    classroom = Classroom(
        title=payload.title,
        description=payload.description,
        instructor_id=instructor.id,
    )
    db.add(classroom)
    await db.commit()
    await db.refresh(classroom)
    return ClassroomResponse.model_validate(classroom)


@router.get("", response_model=List[ClassroomResponse])
async def list_classrooms(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[ClassroomResponse]:
    """List classrooms owned by the instructor or enrolled by the student."""
    if current_user.role == UserRole.INSTRUCTOR:
        result = await db.execute(select(Classroom).where(Classroom.instructor_id == current_user.id))
        return [ClassroomResponse.model_validate(c) for c in result.scalars().all()]

    result = await db.execute(
        select(Classroom)
        .join(Enrollment, Enrollment.classroom_id == Classroom.id)
        .where(Enrollment.student_id == current_user.id)
    )
    return [ClassroomResponse.model_validate(c) for c in result.scalars().all()]


@router.post("/join", response_model=ClassroomResponse)
async def join_classroom(
    payload: ClassroomJoinRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ClassroomResponse:
    """Enroll a student into a classroom using its invite code."""
    code = payload.invite_code.strip().upper()
    result = await db.execute(select(Classroom).where(Classroom.invite_code == code))
    classroom = result.scalar_one_or_none()
    if not classroom:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom invite code not found")

    if classroom.instructor_id == current_user.id:
        return ClassroomResponse.model_validate(classroom)

    existing = await db.execute(
        select(Enrollment).where(
            Enrollment.classroom_id == classroom.id,
            Enrollment.student_id == current_user.id,
        )
    )
    if not existing.scalar_one_or_none():
        db.add(Enrollment(classroom_id=classroom.id, student_id=current_user.id))
        await db.commit()

    return ClassroomResponse.model_validate(classroom)


@router.get("/{classroom_id}", response_model=ClassroomResponse)
async def get_classroom(
    classroom_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ClassroomResponse:
    """Retrieve classroom details."""
    result = await db.execute(select(Classroom).where(Classroom.id == classroom_id))
    classroom = result.scalar_one_or_none()
    if not classroom:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Classroom not found")
    return ClassroomResponse.model_validate(classroom)
