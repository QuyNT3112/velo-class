from pathlib import Path
import pytest
from httpx import AsyncClient


async def _register_user(client: AsyncClient, email: str, name: str, role: str) -> dict:
    resp = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": name, "password": "Password123!", "role": role},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_full_e2e_quiz_and_document_flow(client: AsyncClient) -> None:
    instructor = await _register_user(client, "prof@veloclass.io", "Dr. Nguyen", "INSTRUCTOR")
    student = await _register_user(client, "student@veloclass.io", "Minh Tran", "STUDENT")

    prof_headers = {"Authorization": f"Bearer {instructor['access_token']}"}
    stu_headers = {"Authorization": f"Bearer {student['access_token']}"}

    # 1. Student cannot create classroom (RBAC)
    forbidden = await client.post(
        "/api/v1/classrooms",
        json={"title": "Unauthorized", "description": ""},
        headers=stu_headers,
    )
    assert forbidden.status_code == 403

    # 2. Instructor creates classroom, student joins with invite code
    cls_resp = await client.post(
        "/api/v1/classrooms",
        json={"title": "Physics 101", "description": "Oscillations & Waves"},
        headers=prof_headers,
    )
    assert cls_resp.status_code == 201
    classroom = cls_resp.json()

    join_resp = await client.post(
        "/api/v1/classrooms/join",
        json={"invite_code": classroom["invite_code"]},
        headers=stu_headers,
    )
    assert join_resp.status_code == 200
    assert join_resp.json()["id"] == classroom["id"]

    # 3. Upload edu-test.tex as a quiz
    tex_path = Path(__file__).resolve().parents[2] / "edu-test.tex"
    tex_bytes = tex_path.read_bytes()

    quiz_resp = await client.post(
        "/api/v1/quizzes/upload",
        data={
            "classroom_id": classroom["id"],
            "title": "",
            "mode": "LIVE",
            "time_limit_seconds": "180",
        },
        files={"file": ("edu-test.tex", tex_bytes, "application/x-tex")},
        headers=prof_headers,
    )
    assert quiz_resp.status_code == 201, quiz_resp.text
    quiz = quiz_resp.json()
    assert quiz["title"] == "BÀI KIỂM TRA TRẮC NGHIỆM: DAO ĐỘNG CƠ HỌC"
    assert len(quiz["questions"]) == 3

    # 4. Student submits answers (2 right: Q1=A (1.0), Q2=B (1.5); 1 wrong: Q3=A (0.0))
    q1_id, q2_id, q3_id = [q["id"] for q in quiz["questions"]]
    sub_resp = await client.post(
        f"/api/v1/quizzes/{quiz['id']}/submit",
        json={"answers": {q1_id: "A", q2_id: "B", q3_id: "A"}},
        headers=stu_headers,
    )
    assert sub_resp.status_code == 200, sub_resp.text
    sub_data = sub_resp.json()
    assert sub_data["score"] == 2.5
    assert sub_data["max_score"] == 3.5
    assert len(sub_data["review"]) == 3
    assert sub_data["review"][2]["correct_answer"] == "C"

    # 5. Leaderboard check
    lb_resp = await client.get(f"/api/v1/quizzes/{quiz['id']}/leaderboard", headers=stu_headers)
    assert lb_resp.status_code == 200
    assert lb_resp.json()[0]["student_name"] == "Minh Tran"
    assert lb_resp.json()[0]["score"] == 2.5

    # 6. Document upload + threaded comments + upvote + verify
    doc_resp = await client.post(
        "/api/v1/documents/upload",
        data={"classroom_id": classroom["id"], "title": "Lecture 1 Notes", "module_name": "Week 1"},
        files={"file": ("lecture1.pdf", b"%PDF-1.4 fake pdf content", "application/pdf")},
        headers=prof_headers,
    )
    assert doc_resp.status_code == 201
    doc = doc_resp.json()

    root_comment = await client.post(
        f"/api/v1/documents/{doc['id']}/comments",
        json={"content": "Why is omega equal to 4pi?"},
        headers=stu_headers,
    )
    assert root_comment.status_code == 201
    root_id = root_comment.json()["id"]

    reply_comment = await client.post(
        f"/api/v1/documents/{doc['id']}/comments",
        json={"content": "Because the general form is A cos(omega t + phi).", "parent_id": root_id},
        headers=prof_headers,
    )
    assert reply_comment.status_code == 201
    reply_id = reply_comment.json()["id"]

    await client.post(f"/api/v1/documents/comments/{reply_id}/upvote", headers=stu_headers)
    await client.post(f"/api/v1/documents/comments/{reply_id}/verify?verified=true", headers=prof_headers)

    tree_resp = await client.get(f"/api/v1/documents/{doc['id']}/comments", headers=stu_headers)
    assert tree_resp.status_code == 200
    tree = tree_resp.json()
    assert len(tree) == 1
    assert len(tree[0]["replies"]) == 1
    assert tree[0]["replies"][0]["upvotes"] == 1
    assert tree[0]["replies"][0]["is_verified_answer"] is True
