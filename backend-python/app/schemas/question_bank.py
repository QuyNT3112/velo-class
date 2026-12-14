from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field
from app.models.quiz import QuestionDifficulty, QuizMode
from app.schemas.quiz import QuizOptionSchema


class QuestionBankItemResponse(BaseModel):
    id: str
    classroom_id: str
    subject: str
    chapter: str
    difficulty: QuestionDifficulty
    content_latex: str
    options: List[QuizOptionSchema]
    correct_answer: str
    explanation_latex: str
    points: float
    created_by: str
    created_at: datetime

    model_config = {"from_attributes": True}


class QuestionBankImportResponse(BaseModel):
    imported_count: int
    items: List[QuestionBankItemResponse]


class GenerateVariantsRequest(BaseModel):
    classroom_id: str
    title: str = Field(..., min_length=1, max_length=255)
    question_ids: Optional[List[str]] = None
    subject: Optional[str] = None
    chapter: Optional[str] = None
    difficulty: Optional[QuestionDifficulty] = None
    num_questions: int = Field(default=10, ge=1, le=200)
    num_variants: int = Field(default=2, ge=1, le=20)
    shuffle_questions: bool = True
    shuffle_options: bool = True
    mode: QuizMode = QuizMode.LIVE
    time_limit_seconds: int = Field(default=300, ge=30, le=10800)
    create_live_quizzes: bool = False
    seed: Optional[int] = None


class GeneratedVariantResponse(BaseModel):
    variant_code: str
    quiz_id: Optional[str] = None
    answer_key: Dict[int, str]
    tex_content: str


class GenerateVariantsResponse(BaseModel):
    title: str
    question_count: int
    pdf_available: bool
    variants: List[GeneratedVariantResponse]
    combined_tex: str
