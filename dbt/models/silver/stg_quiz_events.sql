with raw_quiz as (
    select
        cast(event_id as varchar) as event_id,
        cast(event_type as varchar) as event_type,
        cast(timestamp_utc as timestamptz) as event_ts,
        cast(class_id as varchar) as class_id,
        cast(user_id as varchar) as user_id,
        cast(session_id as varchar) as session_id,
        cast(payload_json as json) as payload
    from read_parquet(
        "{{ env_var('VELOCLASS_BRONZE_DIR', '../data_lake/bronze') }}/veloclass.quiz.events/**/*.parquet",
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
    json_extract_string(payload, '$.quiz_id') as quiz_id,
    coalesce(json_extract_string(payload, '$.quiz_title'), 'Untitled Quiz') as quiz_title,
    json_extract_string(payload, '$.question_id') as question_id,
    cast(json_extract(payload, '$.order_index') as integer) as order_index,
    cast(json_extract(payload, '$.is_correct') as boolean) as is_correct,
    cast(json_extract(payload, '$.score') as double) as score,
    cast(json_extract(payload, '$.max_points') as double) as max_points,
    cast(json_extract(payload, '$.time_taken_seconds') as double) as time_taken_seconds
from raw_quiz
where event_type = 'quiz_question_answered'
qualify row_number() over (partition by event_id order by event_ts asc) = 1
