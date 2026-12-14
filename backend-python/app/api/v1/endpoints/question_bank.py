import random
import shutil
from typing import Dict, List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.api.deps import get_current_user, require_instructor
from app.core.database import get_db
from app.models.quiz import Question, QuestionBankItem, QuestionDifficulty, Quiz
from app.models.user import User
from app.schemas.question_bank import (
    GenerateVariantsRequest,
    GenerateVariantsResponse,
    GeneratedVariantResponse,
    QuestionBankImportResponse,
    QuestionBankItemResponse,
)
from app.services.exam_shuffler import (
    compile_tex_to_pdf,
    render_variant_tex,
    shuffle_question_options,
)
from app.services.latex_parser import LaTeXParseError, parse_latex_quiz
from app.services.tikz_compiler import compile_tikz_blocks

router = APIRouter(prefix="/question-bank", tags=["Question Bank"])


@router.post("/import-tex", response_model=QuestionBankImportResponse, status_code=status.HTTP_201_CREATED)
async def import_tex_to_bank(
    classroom_id: str = Form(...),
    subject: str = Form("General"),
    chapter: str = Form("Chapter 1"),
    difficulty: QuestionDifficulty = Form(QuestionDifficulty.MEDIUM),
    file: UploadFile = File(...),
    instructor: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> QuestionBankImportResponse:
    """Parse a .tex file and store each question into the classroom question bank."""
    raw_bytes = await file.read()
    try:
        source = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File must be UTF-8 encoded") from exc

    try:
        parsed = parse_latex_quiz(source)
    except LaTeXParseError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    created_items: List[QuestionBankItem] = []
    for pq in parsed.questions:
        item = QuestionBankItem(
            classroom_id=classroom_id,
            subject=subject.strip() or "General",
            chapter=chapter.strip() or "Chapter 1",
            difficulty=difficulty,
            content_latex=compile_tikz_blocks(pq.content_latex),
            options=[
                {"key": opt.key, "text_latex": compile_tikz_blocks(opt.text_latex)}
                for opt in pq.options
            ],
            correct_answer=pq.correct_answer,
            explanation_latex=compile_tikz_blocks(pq.explanation_latex),
            points=pq.points,
            created_by=instructor.id,
        )
        db.add(item)
        created_items.append(item)

    await db.commit()
    for item in created_items:
        await db.refresh(item)

    return QuestionBankImportResponse(
        imported_count=len(created_items),
        items=[QuestionBankItemResponse.model_validate(item) for item in created_items],
    )


@router.get("/classroom/{classroom_id}", response_model=List[QuestionBankItemResponse])
async def list_question_bank(
    classroom_id: str,
    subject: Optional[str] = Query(None),
    chapter: Optional[str] = Query(None),
    difficulty: Optional[QuestionDifficulty] = Query(None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[QuestionBankItemResponse]:
    """List questions in a classroom's question bank with optional filters."""
    stmt = select(QuestionBankItem).where(QuestionBankItem.classroom_id == classroom_id)
    if subject:
        stmt = stmt.where(QuestionBankItem.subject == subject)
    if chapter:
        stmt = stmt.where(QuestionBankItem.chapter == chapter)
    if difficulty:
        stmt = stmt.where(QuestionBankItem.difficulty == difficulty)
    stmt = stmt.order_by(desc(QuestionBankItem.created_at))

    res = await db.execute(stmt)
    return [QuestionBankItemResponse.model_validate(item) for item in res.scalars().all()]


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question_bank_item(
    item_id: str,
    _: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Remove a question from the question bank (Instructor only)."""
    res = await db.execute(select(QuestionBankItem).where(QuestionBankItem.id == item_id))
    item = res.scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    await db.delete(item)
    await db.commit()


@router.post("/generate-variants", response_model=GenerateVariantsResponse)
async def generate_shuffled_variants(
    payload: GenerateVariantsRequest,
    instructor: User = Depends(require_instructor),
    db: AsyncSession = Depends(get_db),
) -> GenerateVariantsResponse:
    """
    Generate multiple randomized exam variants (shuffling questions and A/B/C/D options)
    from the classroom question bank, optionally creating live Quiz records.
    """
    stmt = select(QuestionBankItem).where(QuestionBankItem.classroom_id == payload.classroom_id)
    if payload.question_ids:
        stmt = stmt.where(QuestionBankItem.id.in_(payload.question_ids))
    else:
        if payload.subject:
            stmt = stmt.where(QuestionBankItem.subject == payload.subject)
        if payload.chapter:
            stmt = stmt.where(QuestionBankItem.chapter == payload.chapter)
        if payload.difficulty:
            stmt = stmt.where(QuestionBankItem.difficulty == payload.difficulty)

    res = await db.execute(stmt.order_by(desc(QuestionBankItem.created_at)))
    pool = list(res.scalars().all())
    if not pool:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No matching questions found in the question bank",
        )

    rng = random.Random(payload.seed)
    selected_count = min(payload.num_questions, len(pool))
    base_selection = pool[:selected_count] if payload.question_ids else rng.sample(pool, selected_count)

    variants_out: List[GeneratedVariantResponse] = []
    combined_parts: List[str] = []

    for v_idx in range(payload.num_variants):
        variant_code = str(101 + v_idx)
        variant_questions = list(base_selection)
        if payload.shuffle_questions:
            rng.shuffle(variant_questions)

        shuffled_payloads = []
        answer_key: Dict[int, str] = {}
        for q_idx, item in enumerate(variant_questions, start=1):
            if payload.shuffle_options:
                new_opts, new_correct = shuffle_question_options(item.options, item.correct_answer, rng)
            else:
                new_opts, new_correct = [dict(o) for o in item.options], item.correct_answer
            answer_key[q_idx] = new_correct
            shuffled_payloads.append(
                {
                    "content_latex": item.content_latex,
                    "options": new_opts,
                    "correct_answer": new_correct,
                    "explanation_latex": item.explanation_latex,
                    "points": item.points,
                }
            )

        tex_content = render_variant_tex(payload.title, variant_code, shuffled_payloads)
        combined_parts.append(tex_content)

        created_quiz_id: Optional[str] = None
        if payload.create_live_quizzes:
            quiz = Quiz(
                classroom_id=payload.classroom_id,
                title=f"{payload.title} (Mã đề {variant_code})",
                mode=payload.mode,
                time_limit_seconds=payload.time_limit_seconds,
                is_active=True,
                source_tex_path="",
                created_by=instructor.id,
            )
            db.add(quiz)
            await db.flush()
            for q_idx, q_data in enumerate(shuffled_payloads):
                db.add(
                    Question(
                        quiz_id=quiz.id,
                        order_index=q_idx,
                        content_latex=q_data["content_latex"],
                        options=q_data["options"],
                        correct_answer=q_data["correct_answer"],
                        explanation_latex=q_data["explanation_latex"],
                        points=q_data["points"],
                    )
                )
            created_quiz_id = quiz.id

        variants_out.append(
            GeneratedVariantResponse(
                variant_code=variant_code,
                quiz_id=created_quiz_id,
                answer_key=answer_key,
                tex_content=tex_content,
            )
        )

    if payload.create_live_quizzes:
        await db.commit()

    return GenerateVariantsResponse(
        title=payload.title,
        question_count=len(base_selection),
        pdf_available=shutil.which("pdflatex") is not None,
        variants=variants_out,
        combined_tex="\n\n% ==========================================\n\n".join(combined_parts),
    )


class ExportPdfRequest(BaseModel):
    tex_content: str
    filename: str = "exam-variant.pdf"


@router.post("/export-pdf")
async def export_variant_pdf(
    payload: ExportPdfRequest,
    _: User = Depends(require_instructor),
) -> Response:
    """Compile a .tex exam variant into PDF using pdflatex (if installed on server)."""
    pdf_bytes = compile_tex_to_pdf(payload.tex_content)
    if pdf_bytes is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="pdflatex is not installed on this server; please download .tex instead.",
        )
    safe_name = payload.filename.replace('"', "") or "exam-variant.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )
