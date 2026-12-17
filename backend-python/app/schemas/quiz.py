from datetime import datetime
from typing import Dict, List, Optional
from pydantic import BaseModel, Field
from app.models.quiz import QuizMode


class QuizOptionSchema(BaseModel):
    key: str
    text_latex: str


class ParsedQuestionSchema(BaseModel):
    question_id: str
    content_latex: str
    options: List[QuizOptionSchema]
    correct_answer: str
    explanation_latex: str = ""
    points: float = 1.0


class LaTeXParseResponse(BaseModel):
    detected_title: Optional[str] = None
    questions: List[ParsedQuestionSchema]
    total_points: float


class QuestionPublicResponse(BaseModel):
    id: str
    order_index: int
    content_latex: str
    options: List[QuizOptionSchema]
    points: float

    model_config = {"from_attributes": True}


class QuestionReviewResponse(QuestionPublicResponse):
    correct_answer: str
    explanation_latex: str


class QuizResponse(BaseModel):
    id: str
    classroom_id: str
    title: str
    mode: QuizMode
    time_limit_seconds: int
    is_active: bool
    created_by: str
    created_at: datetime
    questions: List[QuestionPublicResponse] = []

    model_config = {"from_attributes": True}


class QuizSubmitRequest(BaseModel):
    answers: Dict[str, str] = Field(default_factory=dict)


class QuizSubmissionResponse(BaseModel):
    id: str
    quiz_id: str
    student_id: str
    score: float
    max_score: float
    submitted_at: datetime
    review: List[QuestionReviewResponse] = []


class LeaderboardEntry(BaseModel):
    student_id: str
    student_name: str
    score: float
    max_score: float
    submitted_at: datetime


class MemberAnswerDetail(BaseModel):
    question_id: str
    order_index: int
    selected_answer: str
    correct_answer: str
    is_correct: bool
    points: float


class MemberSubmissionDetail(BaseModel):
    submission_id: str
    student_id: str
    full_name: str
    email: str
    correct_count: int
    total_questions: int
    score: float
    max_score: float
    submitted_at: datetime
    details: List[MemberAnswerDetail]


class SessionArchiveCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    recording_url: str = ""
    summary_markdown: str = ""
    attendance_count: int = 0
    duration_seconds: int = 0


class SessionArchiveResponse(BaseModel):
    id: str
    classroom_id: str
    title: str
    recording_url: str
    summary_markdown: str
    attendance_count: int
    duration_seconds: int
    created_at: datetime

    model_config = {"from_attributes": True}


class StudyCheckRequest(BaseModel):
    question_id: str
    selected_answer: str


class StudyCheckResponse(BaseModel):
    question_id: str
    selected_answer: str
    correct_answer: str
    is_correct: bool
    explanation_latex: str = ""
