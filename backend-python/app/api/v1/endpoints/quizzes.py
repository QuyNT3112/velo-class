import re
from typing import List
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.deps import get_current_user, require_instructor
from app.core.database import get_db
from app.models.quiz import Question, Quiz, QuizMode, QuizSubmission
from app.models.user import User
from app.schemas.quiz import (
    LaTeXParseResponse,
    LeaderboardEntry,
    MemberAnswerDetail,
    MemberSubmissionDetail,
    QuestionPublicResponse,
    QuestionReviewResponse,
    QuizOptionSchema,
    QuizResponse,
    QuizSubmissionResponse,
    QuizSubmitRequest,
    StudyCheckRequest,
    StudyCheckResponse,
)
from app.services.latex_parser import LaTeXParseError, parse_latex_quiz
from app.services.storage import StorageService
from app.services.telemetry import telemetry
from app.services.tikz_compiler import compile_tikz_blocks, get_tikz_cache_dir

router = APIRouter(prefix="/quizzes", tags=["Quizzes"])


def _build_quiz_response(quiz: Quiz, questions: List[Question]) -> QuizResponse:
    return QuizResponse(
        id=quiz.id,
        classroom_id=quiz.classroom_id,
        title=quiz.title,
        mode=quiz.mode,
        time_limit_seconds=quiz.time_limit_seconds,
        is_active=quiz.is_active,
        created_by=quiz.created_by,
        created_at=quiz.created_at,
        questions=[
            QuestionPublicResponse(
                id=q.id,
                order_index=q.order_index,
                content_latex=q.content_latex,
                options=[QuizOptionSchema(**opt) for opt in q.options],
                points=q.points,
            )
            for q in questions
        ],
    )


@router.post("/parse-preview", response_model=LaTeXParseResponse)
async def parse_preview(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
) -> LaTeXParseResponse:
    """Parse an uploaded .tex file and return structured JSON without persisting."""
    raw_bytes = await file.read()
    try:
        source = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File must be UTF-8 encoded") from exc

    try:
        return parse_latex_quiz(source)
    except LaTeXParseError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


@router.post("/upload", response_model=QuizResponse, status_code=status.HTTP_201_CREATED)
async def upload_tex_quiz(
    classroom_id: str = Form(...),
    title: str = Form(""),
    mode: QuizMode = Form(QuizMode.LIVE),
    time_limit_seconds: int = Form(300),
    file: UploadFile = File(...),
    instructor: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> QuizResponse:
    """Upload and parse a .tex quiz file into a classroom quiz (Instructor only)."""
    raw_bytes = await file.read()
    try:
        source = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File must be UTF-8 encoded") from exc

    try:
        parsed = parse_latex_quiz(source)
    except LaTeXParseError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    storage = StorageService()
    tex_key = storage.save_bytes(file.filename or "quiz.tex", raw_bytes, subdir="quizzes")

    quiz_title = title.strip() or parsed.detected_title or "Untitled LaTeX Quiz"
    quiz = Quiz(
        classroom_id=classroom_id,
        title=quiz_title,
        mode=mode,
        time_limit_seconds=max(30, time_limit_seconds),
        is_active=(mode == QuizMode.LIVE),
        source_tex_path=tex_key,
        created_by=instructor.id,
    )
    db.add(quiz)
    await db.flush()

    question_models: List[Question] = []
    for idx, pq in enumerate(parsed.questions):
        compiled_content = compile_tikz_blocks(pq.content_latex)
        compiled_explanation = compile_tikz_blocks(pq.explanation_latex)
        compiled_options = [
            {"key": opt.key, "text_latex": compile_tikz_blocks(opt.text_latex)}
            for opt in pq.options
        ]
        q_model = Question(
            quiz_id=quiz.id,
            order_index=idx,
            content_latex=compiled_content,
            options=compiled_options,
            correct_answer=pq.correct_answer,
            explanation_latex=compiled_explanation,
            points=pq.points,
        )
        db.add(q_model)
        question_models.append(q_model)

    await db.commit()
    await db.refresh(quiz)
    for qm in question_models:
        await db.refresh(qm)

    return _build_quiz_response(quiz, question_models)


@router.get("/tikz/{svg_filename}")
async def get_compiled_tikz_svg(svg_filename: str) -> FileResponse:
    """Serve a compiled TikZ SVG image from the local cache."""
    if not re.fullmatch(r"[a-f0-9]{24}\.svg", svg_filename):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid SVG filename")
    svg_path = get_tikz_cache_dir() / svg_filename
    if not svg_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Compiled TikZ SVG not found")
    return FileResponse(path=str(svg_path), media_type="image/svg+xml")


@router.get("/classroom/{classroom_id}", response_model=List[QuizResponse])
async def list_classroom_quizzes(
    classroom_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[QuizResponse]:
    """List all quizzes belonging to a classroom."""
    res = await db.execute(
        select(Quiz).where(Quiz.classroom_id == classroom_id).order_by(desc(Quiz.created_at))
    )
    quizzes = res.scalars().all()
    responses: List[QuizResponse] = []
    for quiz in quizzes:
        q_res = await db.execute(
            select(Question).where(Question.quiz_id == quiz.id).order_by(Question.order_index)
        )
        responses.append(_build_quiz_response(quiz, list(q_res.scalars().all())))
    return responses


@router.get("/{quiz_id}", response_model=QuizResponse)
async def get_quiz(
    quiz_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuizResponse:
    """Get quiz details and questions (answers withheld until submission)."""
    res = await db.execute(select(Quiz).where(Quiz.id == quiz_id))
    quiz = res.scalar_one_or_none()
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")

    q_res = await db.execute(
        select(Question).where(Question.quiz_id == quiz.id).order_by(Question.order_index)
    )
    return _build_quiz_response(quiz, list(q_res.scalars().all()))


@router.post("/{quiz_id}/activate", response_model=QuizResponse)
async def toggle_quiz_active(
    quiz_id: str,
    active: bool = True,
    _: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> QuizResponse:
    """Activate or deactivate a quiz for live classroom delivery."""
    res = await db.execute(select(Quiz).where(Quiz.id == quiz_id))
    quiz = res.scalar_one_or_none()
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")

    quiz.is_active = active
    await db.commit()
    await db.refresh(quiz)

    q_res = await db.execute(
        select(Question).where(Question.quiz_id == quiz.id).order_by(Question.order_index)
    )
    return _build_quiz_response(quiz, list(q_res.scalars().all()))


@router.post("/{quiz_id}/submit", response_model=QuizSubmissionResponse)
async def submit_quiz(
    quiz_id: str,
    payload: QuizSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> QuizSubmissionResponse:
    """Auto-grade a quiz submission and return score + step-by-step LaTeX explanations."""
    res = await db.execute(select(Quiz).where(Quiz.id == quiz_id))
    quiz = res.scalar_one_or_none()
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found")

    q_res = await db.execute(
        select(Question).where(Question.quiz_id == quiz.id).order_by(Question.order_index)
    )
    questions = list(q_res.scalars().all())

    score = 0.0
    max_score = 0.0
    review: List[QuestionReviewResponse] = []

    for q in questions:
        max_score += q.points
        submitted_key = payload.answers.get(q.id, "").strip().upper()
        is_correct = submitted_key == q.correct_answer.upper()
        q_score = q.points if is_correct else 0.0
        score += q_score
        telemetry.emit_background(
            topic="veloclass.quiz.events",
            event_type="quiz_question_answered",
            class_id=quiz.classroom_id,
            user_id=current_user.id,
            session_id=quiz.id,
            payload={
                "quiz_id": quiz.id,
                "quiz_title": quiz.title,
                "question_id": q.id,
                "order_index": q.order_index,
                "is_correct": is_correct,
                "score": q_score,
                "max_points": q.points,
                "time_taken_seconds": 30.0,
            },
        )
        review.append(
            QuestionReviewResponse(
                id=q.id,
                order_index=q.order_index,
                content_latex=q.content_latex,
                options=[QuizOptionSchema(**opt) for opt in q.options],
                points=q.points,
                correct_answer=q.correct_answer,
                explanation_latex=q.explanation_latex,
            )
        )

    submission = QuizSubmission(
        quiz_id=quiz.id,
        student_id=current_user.id,
        answers=payload.answers,
        score=round(score, 4),
        max_score=round(max_score, 4),
    )
    db.add(submission)
    await db.commit()
    await db.refresh(submission)

    return QuizSubmissionResponse(
        id=submission.id,
        quiz_id=submission.quiz_id,
        student_id=submission.student_id,
        score=submission.score,
        max_score=submission.max_score,
        submitted_at=submission.submitted_at,
        review=review,
    )


@router.get("/{quiz_id}/leaderboard", response_model=List[LeaderboardEntry])
async def get_leaderboard(
    quiz_id: str,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[LeaderboardEntry]:
    """Return ranked submissions for a quiz (highest score, earliest submission)."""
    res = await db.execute(
        select(QuizSubmission, User)
        .join(User, User.id == QuizSubmission.student_id)
        .where(QuizSubmission.quiz_id == quiz_id)
        .order_by(desc(QuizSubmission.score), QuizSubmission.submitted_at)
    )
    rows = res.all()
    return [
        LeaderboardEntry(
            student_id=sub.student_id,
            student_name=user.full_name,
            score=sub.score,
            max_score=sub.max_score,
            submitted_at=sub.submitted_at,
        )
        for sub, user in rows
    ]


@router.get("/{quiz_id}/submissions", response_model=List[MemberSubmissionDetail])
async def list_quiz_submissions_for_instructor(
    quiz_id: str,
    _: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> List[MemberSubmissionDetail]:
    """Return every member's quiz submission with correct counts and per-question answers (Instructor only)."""
    q_res = await db.execute(
        select(Question).where(Question.quiz_id == quiz_id).order_by(Question.order_index)
    )
    questions = list(q_res.scalars().all())

    sub_res = await db.execute(
        select(QuizSubmission, User)
        .join(User, QuizSubmission.student_id == User.id)
        .where(QuizSubmission.quiz_id == quiz_id)
        .order_by(desc(QuizSubmission.score), QuizSubmission.submitted_at)
    )

    results: List[MemberSubmissionDetail] = []
    for sub, usr in sub_res.all():
        details: List[MemberAnswerDetail] = []
        correct_count = 0
        for q in questions:
            selected = str((sub.answers or {}).get(q.id, "")).strip().upper()
            correct = q.correct_answer.strip().upper()
            is_correct = selected == correct
            if is_correct:
                correct_count += 1
            details.append(
                MemberAnswerDetail(
                    question_id=q.id,
                    order_index=q.order_index,
                    selected_answer=selected,
                    correct_answer=correct,
                    is_correct=is_correct,
                    points=q.points,
                )
            )

        results.append(
            MemberSubmissionDetail(
                submission_id=sub.id,
                student_id=usr.id,
                full_name=usr.full_name,
                email=usr.email,
                correct_count=correct_count,
                total_questions=len(questions),
                score=sub.score,
                max_score=sub.max_score,
                submitted_at=sub.submitted_at,
                details=details,
            )
        )

    return results


@router.post("/{quiz_id}/study-check", response_model=StudyCheckResponse)
async def study_check_question(
    quiz_id: str,
    payload: StudyCheckRequest,
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudyCheckResponse:
    """Check a single question immediately for Quizlet-style flashcard study mode."""
    q_res = await db.execute(
        select(Question).where(
            Question.id == payload.question_id,
            Question.quiz_id == quiz_id,
        )
    )
    question = q_res.scalar_one_or_none()
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found in quiz")

    selected = payload.selected_answer.strip().upper()
    correct = question.correct_answer.strip().upper()
    return StudyCheckResponse(
        question_id=question.id,
        selected_answer=selected,
        correct_answer=correct,
        is_correct=(selected == correct),
        explanation_latex=question.explanation_latex or "",
    )
