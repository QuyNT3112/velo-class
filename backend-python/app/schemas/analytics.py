from typing import List
from pydantic import BaseModel


class EngagementBucket(BaseModel):
    bucket_start: str
    active_interactions: int
    unique_users: int


class QuizItemMetric(BaseModel):
    quiz_id: str
    quiz_title: str
    question_id: str
    order_index: int
    accuracy_rate: float
    avg_time_seconds: float
    difficulty_index: float
    attempts: int


class AtRiskStudentAlert(BaseModel):
    user_id: str
    full_name: str
    avg_active_minutes: float
    avg_quiz_accuracy: float
    engagement_score: float
    risk_reason: str


class ClassAnalyticsResponse(BaseModel):
    class_id: str
    total_sessions: int
    avg_engagement_score: float
    engagement_timeline: List[EngagementBucket]
    quiz_item_analysis: List[QuizItemMetric]
    at_risk_students: List[AtRiskStudentAlert]
