select
    quiz_id,
    max(quiz_title) as quiz_title,
    max(class_id) as class_id,
    count(distinct question_id) as question_count
from {{ ref('stg_quiz_events') }}
where quiz_id is not null
group by quiz_id
