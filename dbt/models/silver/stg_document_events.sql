with raw_docs as (
    select
        cast(event_id as varchar) as event_id,
        cast(event_type as varchar) as event_type,
        cast(timestamp_utc as timestamptz) as event_ts,
        cast(class_id as varchar) as class_id,
        cast(user_id as varchar) as user_id,
        cast(session_id as varchar) as session_id,
        cast(payload_json as json) as payload
    from read_parquet(
        "{{ env_var('VELOCLASS_BRONZE_DIR', '../data_lake/bronze') }}/veloclass.document.events/**/*.parquet",
        hive_partitioning = true
    )
)

select
    event_id,
    event_type,
    event_ts,
    cast(event_ts as date) as event_date,
    class_id,
    user_id,
    session_id,
    json_extract_string(payload, '$.document_id') as document_id,
    json_extract_string(payload, '$.title') as document_title,
    coalesce(cast(json_extract(payload, '$.view_seconds') as double), 0.0) as view_seconds
from raw_docs
qualify row_number() over (partition by event_id order by event_ts asc) = 1
