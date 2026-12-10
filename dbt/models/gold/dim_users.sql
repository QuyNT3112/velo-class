select
    user_id,
    coalesce(max(full_name), 'User ' || left(user_id, 6)) as full_name,
    max(user_role) as user_role
from {{ ref('stg_classroom_events') }}
group by user_id
