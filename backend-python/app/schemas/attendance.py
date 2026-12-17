from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class AttendanceInternalEventRequest(BaseModel):
    classroom_id: str
    user_id: str
    role: Literal["INSTRUCTOR", "STUDENT"]
    action: Literal["join", "leave"]
    timestamp: Optional[datetime] = None


class AttendanceActionResponse(BaseModel):
    status: str
    session_id: Optional[str] = None
    session_status: Optional[str] = None


class AttendanceIntervalResponse(BaseModel):
    id: str
    joined_at: datetime
    left_at: Optional[datetime] = None
    duration_seconds: int


class SessionStudentAttendance(BaseModel):
    student_id: str
    student_name: str
    student_email: str
    first_joined_at: datetime
    last_left_at: Optional[datetime] = None
    attended_seconds: int
    attendance_percentage: float
    is_present: bool
    logs: List[AttendanceIntervalResponse]


class ClassSessionAttendanceResponse(BaseModel):
    id: str
    classroom_id: str
    instructor_id: str
    started_at: datetime
    ended_at: Optional[datetime] = None
    duration_seconds: int
    status: str
    students: List[SessionStudentAttendance]


class StudentAttendanceSummary(BaseModel):
    student_id: str
    student_name: str
    student_email: str
    attended_sessions_count: int
    total_ended_sessions: int
    total_attended_seconds: int
    latest_joined_at: Optional[datetime] = None
    latest_left_at: Optional[datetime] = None


class ClassroomAttendanceOverviewResponse(BaseModel):
    classroom_id: str
    threshold_percentage: float = Field(default=70.0)
    total_sessions: int
    total_ended_sessions: int
    student_summary: List[StudentAttendanceSummary]
    sessions: List[ClassSessionAttendanceResponse]
