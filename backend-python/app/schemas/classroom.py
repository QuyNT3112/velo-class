from datetime import datetime
from pydantic import BaseModel, Field


class ClassroomCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: str = ""


class ClassroomJoinRequest(BaseModel):
    invite_code: str = Field(min_length=4, max_length=16)


class ClassroomResponse(BaseModel):
    id: str
    title: str
    description: str
    invite_code: str
    instructor_id: str
    created_at: datetime

    model_config = {"from_attributes": True}
