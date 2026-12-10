import json
from pathlib import Path
import subprocess
import sys
import duckdb
import pyarrow.parquet as pq
import pytest
from httpx import AsyncClient
from app.schemas.telemetry import EventEnvelope

ROOT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT_DIR))

from services.de_consumer.consumer import BronzeConsumer  # noqa: E402
from scripts.seed_telemetry import run_pipeline  # noqa: E402


def test_event_envelope_contract_and_parquet_serialization(tmp_path: Path) -> None:
    """Verify FastAPI EventEnvelope & Node.js producer output serialize cleanly to Bronze Parquet."""
    py_event = EventEnvelope(
        event_type="quiz_question_answered",
        class_id="cls-test",
        user_id="u-1",
        session_id="q-1",
        payload={"quiz_id": "q-1", "is_correct": True, "score": 1.0},
    )

    # Also test Node.js createEventEnvelope output via node -e
    node_script = (
        "const { createEventEnvelope } = require('./backend-node/src/telemetry/producer');"
        "console.log(JSON.stringify(createEventEnvelope({"
        "eventType:'chat_message',classId:'cls-test',userId:'u-1',sessionId:'s-1',payload:{mode:'PUBLIC'}"
        "})));"
    )
    proc = subprocess.run(
        ["node", "-e", node_script],
        cwd=str(ROOT_DIR),
        capture_output=True,
        text=True,
        check=True,
    )
    node_event = json.loads(proc.stdout.strip())

    # Validate Node.js event against Python Pydantic EventEnvelope contract
    validated_node = EventEnvelope.model_validate(node_event)
    assert validated_node.event_type == "chat_message"

    consumer = BronzeConsumer(lake_root=str(tmp_path))
    files = consumer.write_batch_to_parquet(
        "veloclass.classroom.events",
        [py_event.model_dump(mode="json"), validated_node.model_dump(mode="json")],
    )
    assert len(files) == 1
    table = pq.read_table(files[0])
    assert table.num_rows == 2
    assert "payload_json" in table.column_names


@pytest.mark.asyncio
async def test_pipeline_5000_events_dbt_build_and_analytics_api(
    client: AsyncClient, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """
    Simulate 50-student class (5,000+ events), run Bronze Parquet + dbt build (run + test),
    and verify /api/v1/analytics/class/{class_id} returns Gold insights.
    """
    summary = run_pipeline(lake_root=tmp_path)
    assert summary["total_events_generated"] >= 5000
    assert summary["parquet_files_written"] >= 3

    duckdb_path = Path(summary["duckdb_path"])
    assert duckdb_path.exists()

    # Verify Gold tables directly
    conn = duckdb.connect(str(duckdb_path), read_only=True)
    sessions_count = conn.execute("select count(*) from main_gold.fact_attendance_sessions").fetchone()[0]
    quiz_count = conn.execute("select count(*) from main_gold.fact_quiz_responses").fetchone()[0]
    conn.close()
    assert sessions_count == 51  # 50 students + 1 instructor
    assert quiz_count == 150  # 50 students * 3 questions

    # Test Analytics API endpoint
    monkeypatch.setenv("VELOCLASS_DUCKDB_PATH", str(duckdb_path))
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "de_prof@veloclass.io",
            "full_name": "Prof Analytics",
            "password": "Password123!",
            "role": "INSTRUCTOR",
        },
    )
    token = reg.json()["access_token"]

    resp = await client.get(
        "/api/v1/analytics/class/cls-physics-101",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["total_sessions"] == 51
    assert data["avg_engagement_score"] > 0
    assert len(data["engagement_timeline"]) >= 1
    assert len(data["quiz_item_analysis"]) == 3
    assert len(data["at_risk_students"]) >= 5
