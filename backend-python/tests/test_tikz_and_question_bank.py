from pathlib import Path
import random
from types import SimpleNamespace
from unittest.mock import patch
from httpx import ASGITransport, AsyncClient
import pytest
from app.main import app
from app.services.exam_shuffler import shuffle_question_options
from app.services.latex_parser import parse_latex_quiz
from app.services.tikz_compiler import compile_tikz_blocks


def test_compile_tikz_blocks_preserves_raw_when_tools_missing() -> None:
    src = r"Cho hình vẽ: \begin{tikzpicture}\draw (0,0) -- (1,1);\end{tikzpicture}"
    with patch("app.services.tikz_compiler.shutil.which", return_value=None):
        out = compile_tikz_blocks(src)
    assert out == src


def test_compile_tikz_blocks_replaces_with_svg_marker_when_tools_succeed(tmp_path: Path) -> None:
    src = r"Hình: \begin{tikzpicture}\draw (0,0) circle (1);\end{tikzpicture}"

    def fake_which(cmd: str) -> str | None:
        return f"/usr/bin/{cmd}" if cmd in {"pdflatex", "pdf2svg"} else None

    def fake_run(cmd, cwd, capture_output, timeout, check):  # noqa: ANN001
        cwd_path = Path(cwd)
        if "pdflatex" in cmd[0]:
            (cwd_path / "diagram.pdf").write_bytes(b"%PDF-1.4")
        elif "pdf2svg" in cmd[0]:
            (cwd_path / "diagram.svg").write_text("<svg></svg>", encoding="utf-8")
        return SimpleNamespace(returncode=0)

    with (
        patch("app.services.tikz_compiler.get_tikz_cache_dir", return_value=tmp_path),
        patch("app.services.tikz_compiler.shutil.which", side_effect=fake_which),
        patch("app.services.tikz_compiler.subprocess.run", side_effect=fake_run),
    ):
        out = compile_tikz_blocks(src)

    assert out.startswith("Hình: [[TIKZ_SVG:/api/v1/quizzes/tikz/")
    assert out.endswith(".svg]]")
    svg_files = list(tmp_path.glob("*.svg"))
    assert len(svg_files) == 1
    assert svg_files[0].read_text(encoding="utf-8") == "<svg></svg>"


def test_shuffle_question_options_remaps_correct_answer() -> None:
    options = [
        {"key": "A", "text_latex": "Correct Value"},
        {"key": "B", "text_latex": "Wrong 1"},
        {"key": "C", "text_latex": "Wrong 2"},
        {"key": "D", "text_latex": "Wrong 3"},
    ]
    rng = random.Random(42)
    shuffled_opts, new_correct = shuffle_question_options(options, "A", rng)

    assert [o["key"] for o in shuffled_opts] == ["A", "B", "C", "D"]
    matched = [o for o in shuffled_opts if o["text_latex"] == "Correct Value"]
    assert len(matched) == 1
    assert matched[0]["key"] == new_correct


@pytest.mark.asyncio
async def test_question_bank_import_shuffle_and_delete_flow(client: AsyncClient) -> None:
    edu_tex = Path(__file__).resolve().parents[2] / "edu-test.tex"
    tex_bytes = edu_tex.read_bytes()

    if True:
        reg_res = await client.post(
            "/api/v1/auth/register",
            json={
                "email": "bank-inst@veloclass.edu",
                "full_name": "Bank Instructor",
                "password": "Password123!",
                "role": "INSTRUCTOR",
            },
        )
        assert reg_res.status_code == 201
        token = reg_res.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        cls_res = await client.post(
            "/api/v1/classrooms",
            json={"title": "Physics Bank Class", "description": "Test"},
            headers=headers,
        )
        assert cls_res.status_code == 201
        classroom_id = cls_res.json()["id"]

        imp_res = await client.post(
            "/api/v1/question-bank/import-tex",
            data={
                "classroom_id": classroom_id,
                "subject": "Vật lý",
                "chapter": "Dao động",
                "difficulty": "MEDIUM",
            },
            files={"file": ("edu-test.tex", tex_bytes, "application/x-tex")},
            headers=headers,
        )
        assert imp_res.status_code == 201
        imported = imp_res.json()
        assert imported["imported_count"] == 3
        first_item_id = imported["items"][0]["id"]

        list_res = await client.get(
            f"/api/v1/question-bank/classroom/{classroom_id}?difficulty=MEDIUM",
            headers=headers,
        )
        assert list_res.status_code == 200
        assert len(list_res.json()) == 3

        gen_res = await client.post(
            "/api/v1/question-bank/generate-variants",
            json={
                "classroom_id": classroom_id,
                "title": "Kiểm tra 15 phút",
                "num_questions": 3,
                "num_variants": 2,
                "shuffle_questions": True,
                "shuffle_options": True,
                "create_live_quizzes": True,
                "seed": 123,
            },
            headers=headers,
        )
        assert gen_res.status_code == 200
        gen_data = gen_res.json()
        assert len(gen_data["variants"]) == 2
        assert gen_data["variants"][0]["variant_code"] == "101"
        assert gen_data["variants"][0]["quiz_id"] is not None

        # Generated .tex must remain valid for VeloClass LaTeX parser
        parsed_variant = parse_latex_quiz(gen_data["variants"][0]["tex_content"])
        assert len(parsed_variant.questions) == 3

        del_res = await client.delete(
            f"/api/v1/question-bank/{first_item_id}",
            headers=headers,
        )
        assert del_res.status_code == 204
