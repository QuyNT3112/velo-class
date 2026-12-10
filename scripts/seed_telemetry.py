"""
Synthetic Telemetry Generator & End-to-End Lakehouse Integration Runner.
Simulates a 50-student class session generating 5,000+ events across:
  - veloclass.classroom.events (join, leave, chat, draw, hand_raised, sticker, mic)
  - veloclass.quiz.events (per-question responses with latency & accuracy)
  - veloclass.document.events (PDF viewing time)
Runs BronzeConsumer -> Parquet -> dbt build (run + test) -> DuckDB Gold verification.
"""
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import random
import subprocess
import sys
import uuid

ROOT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT_DIR))

from services.de_consumer.consumer import BronzeConsumer  # noqa: E402


def generate_synthetic_session(class_id: str = "cls-physics-101", num_students: int = 50) -> dict:
    random.seed(42)
    base_time = datetime(2026, 12, 10, 9, 0, 0, tzinfo=timezone.utc)

    classroom_events = []
    quiz_events = []
    document_events = []

    # Instructor
    inst_id = "inst-001"
    classroom_events.append(
        {
            "event_id": str(uuid.uuid4()),
            "event_type": "user_joined_room",
            "timestamp_utc": base_time.isoformat(),
            "class_id": class_id,
            "user_id": inst_id,
            "session_id": f"sess-{inst_id}",
            "payload": {"fullName": "Dr. Nguyen", "role": "INSTRUCTOR"},
        }
    )

    quiz_id = "quiz-oscillations-01"
    questions = [
        ("q-1", 0, 0.85, 22.0),
        ("q-2", 1, 0.45, 48.0),
        ("q-3", 2, 0.72, 31.0),
    ]

    for i in range(1, num_students + 1):
        uid = f"stu-{i:03d}"
        sid = f"sess-{uid}"
        full_name = f"Student {i:03d}"

        # Make 5 students "at-risk" (short attendance + low quiz accuracy)
        is_at_risk = i <= 5
        duration_mins = random.randint(5, 11) if is_at_risk else random.randint(25, 55)
        join_ts = base_time + timedelta(seconds=random.randint(0, 120))
        leave_ts = join_ts + timedelta(minutes=duration_mins)

        join_ev = {
            "event_id": str(uuid.uuid4()),
            "event_type": "user_joined_room",
            "timestamp_utc": join_ts.isoformat(),
            "class_id": class_id,
            "user_id": uid,
            "session_id": sid,
            "payload": {"fullName": full_name, "role": "STUDENT"},
        }
        classroom_events.append(join_ev)

        # Intentional duplicate event_id to verify Silver deduplication
        if i == 1:
            classroom_events.append(dict(join_ev))

        # ~100 granular interaction events per student -> 5,000+ total classroom events
        interaction_types = [
            "chat_message",
            "canvas_stroke",
            "sticker_reaction",
            "hand_raised",
            "mic_toggled",
        ]
        num_interactions = 20 if is_at_risk else 105
        for k in range(num_interactions):
            ev_ts = join_ts + timedelta(seconds=int((k / max(1, num_interactions)) * duration_mins * 60))
            ev_type = random.choices(interaction_types, weights=[35, 30, 20, 5, 10])[0]
            classroom_events.append(
                {
                    "event_id": str(uuid.uuid4()),
                    "event_type": ev_type,
                    "timestamp_utc": ev_ts.isoformat(),
                    "class_id": class_id,
                    "user_id": uid,
                    "session_id": sid,
                    "payload": {"fullName": full_name, "role": "STUDENT"},
                }
            )

        classroom_events.append(
            {
                "event_id": str(uuid.uuid4()),
                "event_type": "user_left_room",
                "timestamp_utc": leave_ts.isoformat(),
                "class_id": class_id,
                "user_id": uid,
                "session_id": sid,
                "payload": {"fullName": full_name, "role": "STUDENT"},
            }
        )

        # Quiz responses
        for q_id, order_idx, base_acc, base_time_sec in questions:
            acc_prob = 0.2 if is_at_risk else base_acc
            is_correct = random.random() < acc_prob
            quiz_events.append(
                {
                    "event_id": str(uuid.uuid4()),
                    "event_type": "quiz_question_answered",
                    "timestamp_utc": (join_ts + timedelta(minutes=10)).isoformat(),
                    "class_id": class_id,
                    "user_id": uid,
                    "session_id": quiz_id,
                    "payload": {
                        "quiz_id": quiz_id,
                        "quiz_title": "Dao động cơ học",
                        "question_id": q_id,
                        "order_index": order_idx,
                        "is_correct": is_correct,
                        "score": 1.0 if is_correct else 0.0,
                        "max_points": 1.0,
                        "time_taken_seconds": round(base_time_sec + random.uniform(-8, 12), 1),
                    },
                }
            )

        # Document viewing event
        document_events.append(
            {
                "event_id": str(uuid.uuid4()),
                "event_type": "document_viewed",
                "timestamp_utc": (join_ts + timedelta(minutes=5)).isoformat(),
                "class_id": class_id,
                "user_id": uid,
                "session_id": "doc-lecture-1",
                "payload": {
                    "document_id": "doc-lecture-1",
                    "title": "Lecture 1: Harmonic Motion",
                    "view_seconds": random.randint(30, 300),
                },
            }
        )

    return {
        "veloclass.classroom.events": classroom_events,
        "veloclass.quiz.events": quiz_events,
        "veloclass.document.events": document_events,
    }


def run_pipeline(lake_root: Path | None = None) -> dict:
    resolved_lake = lake_root or (ROOT_DIR / "data_lake")
    batches = generate_synthetic_session()
    total_events = sum(len(v) for v in batches.values())

    consumer = BronzeConsumer(lake_root=str(resolved_lake))
    written_files = []
    for topic, events in batches.items():
        written_files.extend(consumer.write_batch_to_parquet(topic, events))

    dbt_dir = ROOT_DIR / "dbt"
    bronze_dir = resolved_lake / "bronze"
    duckdb_path = resolved_lake / "veloclass_lakehouse.duckdb"

    env = os.environ.copy()
    env["VELOCLASS_BRONZE_DIR"] = str(bronze_dir).replace("\\", "/")
    env["VELOCLASS_DUCKDB_PATH"] = str(duckdb_path)

    dbt_exe = Path(sys.executable).parent / ("dbt.exe" if os.name == "nt" else "dbt")
    res = subprocess.run(
        [str(dbt_exe), "build", "--project-dir", str(dbt_dir), "--profiles-dir", str(dbt_dir)],
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode != 0:
        raise RuntimeError(f"dbt build failed:\n{res.stdout}\n{res.stderr}")

    return {
        "total_events_generated": total_events,
        "parquet_files_written": len(written_files),
        "duckdb_path": str(duckdb_path),
        "dbt_output": res.stdout,
    }


if __name__ == "__main__":
    summary = run_pipeline()
    print(f"Generated {summary['total_events_generated']} events across {summary['parquet_files_written']} Parquet files.")
    print(summary["dbt_output"])
