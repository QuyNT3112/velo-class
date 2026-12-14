from datetime import datetime, timezone
import enum
import uuid
from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


class QuizMode(str, enum.Enum):
    LIVE = "LIVE"
    HOMEWORK = "HOMEWORK"


class QuestionDifficulty(str, enum.Enum):
    EASY = "EASY"
    MEDIUM = "MEDIUM"
    HARD = "HARD"


class Quiz(Base):
    """Quiz entity parsed from a .tex file or created by an instructor."""

    __tablename__ = "quizzes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    classroom_id: Mapped[str] = mapped_column(String(36), ForeignKey("classrooms.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    mode: Mapped[QuizMode] = mapped_column(Enum(QuizMode), default=QuizMode.LIVE, nullable=False)
    time_limit_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    source_tex_path: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


class Question(Base):
    """Structured multiple-choice question parsed from LaTeX."""

    __tablename__ = "questions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    quiz_id: Mapped[str] = mapped_column(String(36), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    order_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    content_latex: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[list] = mapped_column(JSON, nullable=False)  # [{key: str, text_latex: str}]
    correct_answer: Mapped[str] = mapped_column(String(16), nullable=False)
    explanation_latex: Mapped[str] = mapped_column(Text, default="", nullable=False)
    points: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)


class QuizSubmission(Base):
    """Student submission and auto-graded score for a quiz."""

    __tablename__ = "quiz_submissions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    quiz_id: Mapped[str] = mapped_column(String(36), ForeignKey("quizzes.id", ondelete="CASCADE"), nullable=False)
    student_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    answers: Mapped[dict] = mapped_column(JSON, nullable=False)  # {question_id: selected_key}
    score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


class SessionArchive(Base):
    """Recorded class session metadata and automated summary."""

    __tablename__ = "session_archives"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    classroom_id: Mapped[str] = mapped_column(String(36), ForeignKey("classrooms.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    recording_url: Mapped[str] = mapped_column(String(512), default="", nullable=False)
    summary_markdown: Mapped[str] = mapped_column(Text, default="", nullable=False)
    attendance_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )


class QuestionBankItem(Base):
    """Reusable question stored in a classroom's question bank by subject, chapter, and difficulty."""

    __tablename__ = "question_bank_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    classroom_id: Mapped[str] = mapped_column(String(36), ForeignKey("classrooms.id"), nullable=False)
    subject: Mapped[str] = mapped_column(String(128), default="General", nullable=False)
    chapter: Mapped[str] = mapped_column(String(128), default="Chapter 1", nullable=False)
    difficulty: Mapped[QuestionDifficulty] = mapped_column(
        Enum(QuestionDifficulty), default=QuestionDifficulty.MEDIUM, nullable=False
    )
    content_latex: Mapped[str] = mapped_column(Text, nullable=False)
    options: Mapped[list] = mapped_column(JSON, nullable=False)  # [{key: str, text_latex: str}]
    correct_answer: Mapped[str] = mapped_column(String(16), nullable=False)
    explanation_latex: Mapped[str] = mapped_column(Text, default="", nullable=False)
    points: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
