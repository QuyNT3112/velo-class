select
    attendance_session_sk,
    class_id,
    user_id,
    session_id,
    session_date as date_day,
    session_start_ts,
    session_end_ts,
    active_minutes,
    mic_toggle_count,
    draw_stroke_count,
    chat_message_count,
    hand_raise_count,
    reaction_count,
    round(
        active_minutes * 0.5
        + hand_raise_count * 3.0
        + chat_message_count * 2.0
        + draw_stroke_count * 1.5
        + reaction_count * 1.0
        + mic_toggle_count * 1.0,
        2
    ) as engagement_score
from {{ ref('int_user_sessions') }}
