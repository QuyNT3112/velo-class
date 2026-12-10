import json
import os
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional
import uuid
import pyarrow as pa
import pyarrow.parquet as pq
from pydantic import BaseModel, ValidationError


TOPICS = [
    "veloclass.classroom.events",
    "veloclass.quiz.events",
    "veloclass.document.events",
]


class BronzeEventContract(BaseModel):
    """Strict Redpanda event contract validated before writing Bronze Parquet."""

    event_id: str
    event_type: str
    timestamp_utc: str
    class_id: str
    user_id: str
    session_id: str
    payload: Dict[str, Any]


BRONZE_ARROW_SCHEMA = pa.schema(
    [
        ("event_id", pa.string()),
        ("event_type", pa.string()),
        ("timestamp_utc", pa.string()),
        ("class_id", pa.string()),
        ("user_id", pa.string()),
        ("session_id", pa.string()),
        ("payload_json", pa.string()),
    ]
)


class BronzeConsumer:
    """
    Reads telemetry batches from Redpanda or local JSONL spool and writes
    date-partitioned Apache Parquet files into the Bronze Lakehouse layer:
      <lake_root>/bronze/<topic>/dt=YYYY-MM-DD/part-<uuid>.parquet
    """

    def __init__(self, lake_root: Optional[str] = None) -> None:
        default_root = Path(__file__).resolve().parents[2] / "data_lake"
        self.lake_root = Path(lake_root or os.getenv("LAKE_LOCAL_PATH", str(default_root)))
        self.spool_dir = self.lake_root / "spool"
        self.bronze_dir = self.lake_root / "bronze"
        self.bronze_dir.mkdir(parents=True, exist_ok=True)

    def write_batch_to_parquet(self, topic: str, raw_events: Iterable[Dict[str, Any]]) -> List[Path]:
        """Validate events against BronzeEventContract and write partitioned Parquet files."""
        by_date: Dict[str, List[Dict[str, str]]] = {}

        for raw in raw_events:
            try:
                ev = BronzeEventContract.model_validate(raw)
            except ValidationError:
                continue

            dt_part = ev.timestamp_utc[:10]
            by_date.setdefault(dt_part, []).append(
                {
                    "event_id": ev.event_id,
                    "event_type": ev.event_type,
                    "timestamp_utc": ev.timestamp_utc,
                    "class_id": ev.class_id,
                    "user_id": ev.user_id,
                    "session_id": ev.session_id,
                    "payload_json": json.dumps(ev.payload, ensure_ascii=False),
                }
            )

        written_files: List[Path] = []
        for dt_part, rows in by_date.items():
            partition_dir = self.bronze_dir / topic / f"dt={dt_part}"
            partition_dir.mkdir(parents=True, exist_ok=True)
            out_file = partition_dir / f"part-{uuid.uuid4().hex[:12]}.parquet"

            table = pa.Table.from_pylist(rows, schema=BRONZE_ARROW_SCHEMA)
            pq.write_table(table, out_file, compression="snappy")
            written_files.append(out_file)

            # Optional MinIO upload when LAKE_BACKEND=minio
            if os.getenv("LAKE_BACKEND", "local") == "minio":
                self._upload_to_minio(out_file, f"bronze/{topic}/dt={dt_part}/{out_file.name}")

        return written_files

    def _upload_to_minio(self, local_file: Path, object_key: str) -> None:
        import boto3  # type: ignore[import-untyped]

        s3 = boto3.client(
            "s3",
            endpoint_url=os.getenv("MINIO_ENDPOINT", "http://localhost:9000"),
            aws_access_key_id=os.getenv("MINIO_ACCESS_KEY", "veloclass_minio"),
            aws_secret_access_key=os.getenv("MINIO_SECRET_KEY", "veloclass_minio_secret"),
        )
        bucket = os.getenv("MINIO_LAKE_BUCKET", "veloclass-lake")
        try:
            s3.head_bucket(Bucket=bucket)
        except Exception:
            s3.create_bucket(Bucket=bucket)
        s3.upload_file(str(local_file), bucket, object_key)

    def consume_spool_once(self) -> int:
        """Drain local JSONL spool files into Bronze Parquet partitions."""
        total_events = 0
        if not self.spool_dir.exists():
            return 0

        for topic in TOPICS:
            spool_file = self.spool_dir / f"{topic}.jsonl"
            if not spool_file.exists():
                continue

            lines = spool_file.read_text(encoding="utf-8").splitlines()
            if not lines:
                continue

            events: List[Dict[str, Any]] = []
            for line in lines:
                line = line.strip()
                if not line:
                    continue
                try:
                    events.append(json.loads(line))
                except json.JSONDecodeError:
                    continue

            if events:
                self.write_batch_to_parquet(topic, events)
                total_events += len(events)

            # Truncate processed spool
            spool_file.write_text("", encoding="utf-8")

        return total_events


    def run_forever(self, poll_interval_seconds: float = 5.0) -> None:
        """Run continuous ingestion from Redpanda (if configured) and local spool."""
        import time

        bootstrap = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "").strip()
        if bootstrap:
            try:
                from kafka import KafkaConsumer  # type: ignore[import-untyped]

                kafka_consumer = KafkaConsumer(
                    *TOPICS,
                    bootstrap_servers=bootstrap.split(","),
                    value_deserializer=lambda m: json.loads(m.decode("utf-8")),
                    auto_offset_reset="earliest",
                    enable_auto_commit=True,
                    group_id="veloclass-bronze-consumer",
                    consumer_timeout_ms=int(poll_interval_seconds * 1000),
                )
                while True:
                    batches: Dict[str, List[Dict[str, Any]]] = {}
                    for msg in kafka_consumer:
                        batches.setdefault(msg.topic, []).append(msg.value)
                    for topic, events in batches.items():
                        self.write_batch_to_parquet(topic, events)
                    self.consume_spool_once()
            except Exception as exc:
                print(f"Kafka consumer fallback to spool mode ({exc})")

        while True:
            processed = self.consume_spool_once()
            if processed:
                print(f"BronzeConsumer processed {processed} spooled events.")
            time.sleep(poll_interval_seconds)


if __name__ == "__main__":
    consumer = BronzeConsumer()
    if os.getenv("RUN_ONCE", "0") == "1":
        count = consumer.consume_spool_once()
        print(f"BronzeConsumer processed {count} spooled events into Parquet.")
    else:
        consumer.run_forever()
