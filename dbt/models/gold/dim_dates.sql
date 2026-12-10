select distinct
    event_date as date_day,
    extract(year from event_date) as year_num,
    extract(month from event_date) as month_num,
    extract(day from event_date) as day_num,
    extract(dow from event_date) as day_of_week
from (
    select event_date from {{ ref('stg_classroom_events') }}
    union all
    select event_date from {{ ref('stg_quiz_events') }}
)
