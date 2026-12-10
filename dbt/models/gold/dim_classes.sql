select distinct
    class_id
from (
    select class_id from {{ ref('stg_classroom_events') }}
    union all
    select class_id from {{ ref('stg_quiz_events') }}
)
