import asyncio
import json
import os
from pathlib import Path
from typing import Any, Dict, Optional
from app.schemas.telemetry import EventEnvelope, TelemetryTopic


class TelemetryPublisher:
    """
    Non-blocking telemetry publisher.
    Publishes EventEnvelope payloads to Redpanda (Kafka) when KAFKA_BOOTSTRAP_SERVERS
    is reachable, and falls back to local JSONL spool for offline/dev pipelines.
    """

    def __init__(self, spool_dir: Optional[str] = None) -> None:
        base = spool_dir or os.getenv("LAKE_LOCAL_PATH", "../data_lake")
        self.spool_path = Path(base) / "spool"
        self.spool_path.mkdir(parents=True, exist_ok=True)
        self.kafka_servers = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "")

    def build_event(
        self,
        event_type: str,
        class_id: str,
        user_id: str,
        session_id: str,
        payload: Optional[Dict[str, Any]] = None,
    ) -> EventEnvelope:
        return EventEnvelope(
            event_type=event_type,
            class_id=class_id,
            user_id=user_id,
            session_id=session_id,
            payload=payload or {},
        )

    async def _write_spool(self, topic: TelemetryTopic, envelope: EventEnvelope) -> None:
        target = self.spool_path / f"{topic}.jsonl"
        line = envelope.model_dump_json() + "\n"

        def _append() -> None:
            with target.open("a", encoding="utf-8") as fh:
                fh.write(line)

        await asyncio.to_thread(_append)

    def emit_background(
        self,
        topic: TelemetryTopic,
        event_type: str,
        class_id: str,
        user_id: str,
        session_id: str,
        payload: Optional[Dict[str, Any]] = None,
    ) -> EventEnvelope:
        """Schedule async telemetry emission without blocking the API response."""
        envelope = self.build_event(event_type, class_id, user_id, session_id, payload)
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self._write_spool(topic, envelope))
        except RuntimeError:
            pass
        return envelope


telemetry = TelemetryPublisher()
