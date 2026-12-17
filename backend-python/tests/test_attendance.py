from datetime import datetime, timedelta, timezone
import pytest
from httpx import AsyncClient
from app.core.config import get_settings


async def _register_and_login(
    client: AsyncClient, email: str, full_name: str, role: str
) -> dict:
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": "Password123!", "role": role},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_attendance_70_percent_rule_and_cumulative_sessions(client: AsyncClient) -> None:
    settings = get_settings()
    secret_headers = {"X-Internal-Secret": settings.JWT_SECRET_KEY}

    # 1. Setup instructor, another instructor, and two students
    inst_data = await _register_and_login(client, "inst_att@velo.edu", "GV Chinh", "INSTRUCTOR")
    other_inst = await _register_and_login(client, "other_inst@velo.edu", "GV Khac", "INSTRUCTOR")
    stu1 = await _register_and_login(client, "stu1_att@velo.edu", "Hoc Vien A", "STUDENT")
    stu2 = await _register_and_login(client, "stu2_att@velo.edu", "Hoc Vien B", "STUDENT")

    inst_headers = {"Authorization": f"Bearer {inst_data['access_token']}"}
    other_headers = {"Authorization": f"Bearer {other_inst['access_token']}"}
    stu1_headers = {"Authorization": f"Bearer {stu1['access_token']}"}
    stu2_headers = {"Authorization": f"Bearer {stu2['access_token']}"}

    cls_resp = await client.post(
        "/api/v1/classrooms",
        json={"title": "Toan Cao Cap", "description": "Attendance test"},
        headers=inst_headers,
    )
    assert cls_resp.status_code == 201
    classroom = cls_resp.json()
    cid = classroom["id"]
    invite = classroom["invite_code"]

    await client.post("/api/v1/classrooms/join", json={"invite_code": invite}, headers=stu1_headers)
    await client.post("/api/v1/classrooms/join", json={"invite_code": invite}, headers=stu2_headers)

    # 2. Session 1: 100 minutes long (t0 -> t0 + 100m)
    t0 = datetime(2026, 12, 17, 8, 0, 0, tzinfo=timezone.utc)
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": inst_data["user"]["id"],
            "role": "INSTRUCTOR",
            "action": "join",
            "timestamp": t0.isoformat(),
        },
        headers=secret_headers,
    )
    # Student 1 attends 80 mins (> 70%) -> Present (1 buoi)
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu1["user"]["id"],
            "role": "STUDENT",
            "action": "join",
            "timestamp": (t0 + timedelta(minutes=10)).isoformat(),
        },
        headers=secret_headers,
    )
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu1["user"]["id"],
            "role": "STUDENT",
            "action": "leave",
            "timestamp": (t0 + timedelta(minutes=90)).isoformat(),
        },
        headers=secret_headers,
    )
    # Student 2 attends exactly 70 mins (70.0%, NOT > 70%) -> Absent (0 buoi)
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu2["user"]["id"],
            "role": "STUDENT",
            "action": "join",
            "timestamp": t0.isoformat(),
        },
        headers=secret_headers,
    )
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu2["user"]["id"],
            "role": "STUDENT",
            "action": "leave",
            "timestamp": (t0 + timedelta(minutes=70)).isoformat(),
        },
        headers=secret_headers,
    )
    # Instructor ends Session 1
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": inst_data["user"]["id"],
            "role": "INSTRUCTOR",
            "action": "leave",
            "timestamp": (t0 + timedelta(minutes=100)).isoformat(),
        },
        headers=secret_headers,
    )

    # 3. Session 2: 100 minutes long (t1 -> t1 + 100m)
    t1 = t0 + timedelta(days=1)
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": inst_data["user"]["id"],
            "role": "INSTRUCTOR",
            "action": "join",
            "timestamp": t1.isoformat(),
        },
        headers=secret_headers,
    )
    # Student 1 rejoins in two intervals: 40m + 35m = 75m (75% > 70%) -> Present (cumulative: 2 buoi)
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu1["user"]["id"],
            "role": "STUDENT",
            "action": "join",
            "timestamp": t1.isoformat(),
        },
        headers=secret_headers,
    )
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu1["user"]["id"],
            "role": "STUDENT",
            "action": "leave",
            "timestamp": (t1 + timedelta(minutes=40)).isoformat(),
        },
        headers=secret_headers,
    )
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu1["user"]["id"],
            "role": "STUDENT",
            "action": "join",
            "timestamp": (t1 + timedelta(minutes=50)).isoformat(),
        },
        headers=secret_headers,
    )
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu1["user"]["id"],
            "role": "STUDENT",
            "action": "leave",
            "timestamp": (t1 + timedelta(minutes=85)).isoformat(),
        },
        headers=secret_headers,
    )
    # Student 2 joins at +20m and stays until instructor leaves (auto-closed at 80m = 80% > 70%) -> 1 buoi
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": stu2["user"]["id"],
            "role": "STUDENT",
            "action": "join",
            "timestamp": (t1 + timedelta(minutes=20)).isoformat(),
        },
        headers=secret_headers,
    )
    await client.post(
        "/api/v1/attendance/internal/event",
        json={
            "classroom_id": cid,
            "user_id": inst_data["user"]["id"],
            "role": "INSTRUCTOR",
            "action": "leave",
            "timestamp": (t1 + timedelta(minutes=100)).isoformat(),
        },
        headers=secret_headers,
    )

    # 4. Access control: student and non-owner instructor must get 403
    stu_view = await client.get(f"/api/v1/attendance/classroom/{cid}", headers=stu1_headers)
    assert stu_view.status_code == 403

    other_view = await client.get(f"/api/v1/attendance/classroom/{cid}", headers=other_headers)
    assert other_view.status_code == 403

    # 5. Owner instructor views overview
    ov_resp = await client.get(f"/api/v1/attendance/classroom/{cid}", headers=inst_headers)
    assert ov_resp.status_code == 200
    ov = ov_resp.json()

    assert ov["total_sessions"] == 2
    assert ov["total_ended_sessions"] == 2
    assert ov["threshold_percentage"] == 70.0

    by_id = {s["student_id"]: s for s in ov["student_summary"]}
    assert by_id[stu1["user"]["id"]]["attended_sessions_count"] == 2
    assert by_id[stu2["user"]["id"]]["attended_sessions_count"] == 1
    assert by_id[stu1["user"]["id"]]["latest_joined_at"] is not None
    assert by_id[stu1["user"]["id"]]["latest_left_at"] is not None
