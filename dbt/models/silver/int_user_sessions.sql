with base as (
    select * from {{ ref('stg_classroom_events') }}
),

session_bounds as (
    select
        class_id,
        user_id,
        session_id,
        min(event_ts) as session_start_ts,
        max(event_ts) as session_end_ts,
        min(event_date) as session_date,
        max(full_name) as full_name,
        max(user_role) as user_role,
        count(*) filter (where event_type = 'hand_raised') as hand_raise_count,
        count(*) filter (where event_type = 'sticker_reaction') as reaction_count,
        count(*) filter (where event_type = 'canvas_stroke') as draw_stroke_count,
        count(*) filter (where event_type = 'chat_message') as chat_message_count,
        count(*) filter (where event_type = 'mic_toggled') as mic_toggle_count
    from base
    group by class_id, user_id, session_id
)

select
    md5(class_id || '|' || user_id || '|' || session_id) as attendance_session_sk,
    class_id,
    user_id,
    session_id,
    session_date,
    session_start_ts,
    session_end_ts,
    greatest(1.0, round(epoch(session_end_ts - session_start_ts) / 60.0, 2)) as active_minutes,
    full_name,
    user_role,
    hand_raise_count,
    reaction_count,
    draw_stroke_count,
    chat_message_count,
    mic_toggle_count
from session_bounds
