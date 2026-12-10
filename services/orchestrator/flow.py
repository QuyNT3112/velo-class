import os
from pathlib import Path
import subprocess
import sys
from prefect import flow, task

ROOT_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT_DIR))

from services.de_consumer.consumer import BronzeConsumer  # noqa: E402


@task(name="compact-bronze-spool", retries=2, retry_delay_seconds=5)
def compact_bronze_spool(lake_root: str) -> int:
    """Drain spooled telemetry events into partitioned Bronze Parquet files."""
    consumer = BronzeConsumer(lake_root=lake_root)
    return consumer.consume_spool_once()


@task(name="run-dbt-build")
def run_dbt_build(dbt_dir: str, bronze_dir: str, duckdb_path: str) -> str:
    """Execute dbt build (Silver + Gold models & data quality tests)."""
    env = os.environ.copy()
    env["VELOCLASS_BRONZE_DIR"] = bronze_dir
    env["VELOCLASS_DUCKDB_PATH"] = duckdb_path

    dbt_exe = Path(sys.executable).parent / ("dbt.exe" if os.name == "nt" else "dbt")
    cmd = [str(dbt_exe), "build", "--project-dir", dbt_dir, "--profiles-dir", dbt_dir]
    result = subprocess.run(cmd, env=env, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"dbt build failed:\n{result.stdout}\n{result.stderr}")
    return result.stdout


@flow(name="veloclass-lakehouse-etl")
def veloclass_lakehouse_flow(lake_root: str | None = None) -> dict:
    """Orchestrate Bronze ingestion compaction followed by dbt Silver/Gold build & tests."""
    resolved_lake = Path(lake_root or ROOT_DIR / "data_lake")
    dbt_dir = ROOT_DIR / "dbt"
    bronze_dir = resolved_lake / "bronze"
    duckdb_path = resolved_lake / "veloclass_lakehouse.duckdb"

    ingested = compact_bronze_spool(str(resolved_lake))
    dbt_output = run_dbt_build(str(dbt_dir), str(bronze_dir).replace("\\", "/"), str(duckdb_path))
    return {"ingested_events": ingested, "dbt_status": "passed", "dbt_summary_tail": dbt_output[-400:]}


if __name__ == "__main__":
    summary = veloclass_lakehouse_flow()
    print(summary)
