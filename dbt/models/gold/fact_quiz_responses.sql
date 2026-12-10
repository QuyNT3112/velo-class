with quiz_base as (
    select * from {{ ref('stg_quiz_events') }}
)

select
    event_id as response_sk,
    class_id,
    user_id,
    quiz_id,
    question_id,
    order_index,
    event_date as date_day,
    event_ts,
    is_correct,
    score,
    max_points,
    time_taken_seconds,
    round(
        1.0 - avg(case when is_correct then 1.0 else 0.0 end) over (partition by question_id),
        4
    ) as question_difficulty_index
from quiz_base
where quiz_id is not null and question_id is not null
