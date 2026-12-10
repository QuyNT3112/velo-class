from datetime import datetime, timezone
from typing import Any, Dict, Literal
import uuid
from pydantic import BaseModel, Field

TelemetryTopic = Literal[
    "veloclass.classroom.events",
    "veloclass.quiz.events",
    "veloclass.document.events",
]


class EventEnvelope(BaseModel):
    """Unified telemetry event contract emitted by Node.js and FastAPI services."""

    event_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    event_type: str = Field(min_length=1, max_length=128)
    timestamp_utc: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    class_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    session_id: str = Field(min_length=1)
    payload: Dict[str, Any] = Field(default_factory=dict)
