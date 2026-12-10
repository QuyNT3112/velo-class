from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class DocumentResponse(BaseModel):
    id: str
    classroom_id: str
    module_name: str
    title: str
    file_path: str
    content_type: str
    uploaded_by: str
    created_at: datetime

    model_config = {"from_attributes": True}


class CommentCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=4000)
    parent_id: Optional[str] = None


class CommentResponse(BaseModel):
    id: str
    document_id: str
    author_id: str
    author_name: str = ""
    author_role: str = "STUDENT"
    parent_id: Optional[str] = None
    content: str
    upvotes: int
    is_verified_answer: bool
    created_at: datetime
    replies: List["CommentResponse"] = []


CommentResponse.model_rebuild()
