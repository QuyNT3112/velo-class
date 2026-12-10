from pathlib import Path
import pytest
from app.services.latex_parser import LaTeXParseError, parse_latex_quiz


def test_parse_edu_test_tex() -> None:
    """Verify VeloClass parser handles the provided edu-test.tex fixture accurately."""
    tex_path = Path(__file__).resolve().parents[2] / "edu-test.tex"
    assert tex_path.exists(), f"Missing fixture: {tex_path}"

    source = tex_path.read_text(encoding="utf-8")
    result = parse_latex_quiz(source)

    assert result.detected_title == "BÀI KIỂM TRA TRẮC NGHIỆM: DAO ĐỘNG CƠ HỌC"
    assert len(result.questions) == 3
    assert result.total_points == 3.5

    q1 = result.questions[0]
    assert q1.points == 1.0
    assert q1.correct_answer == "A"
    assert len(q1.options) == 4
    assert r"\omega = 4\pi \text{ rad/s}" in q1.options[0].text_latex
    assert r"\frac{\pi}{3}" in q1.explanation_latex

    q2 = result.questions[1]
    assert q2.points == 1.5
    assert q2.correct_answer == "B"
    assert r"\int_{0}^{\frac{\pi}{2}}" in q2.content_latex
    assert r"\left.\frac{u^3}{3}\right|_{0}^{1}" in q2.explanation_latex

    q3 = result.questions[2]
    assert q3.points == 1.0
    assert q3.correct_answer == "C"
    assert r"\mathbb{Z}" in q3.options[2].text_latex


def test_parse_preserves_escaped_percent_and_strips_comments() -> None:
    source = r"""
    % Full line comment
    \begin{question}[points=2]
    What is $50\%$ of $100$? % inline comment
    \choice{A}{$25$}
    \choice{B}{$50$}
    \answer{B}
    \explanation{Half of $100$ is $50$.}
    \end{question}
    """
    res = parse_latex_quiz(source)
    assert len(res.questions) == 1
    assert r"50\%" in res.questions[0].content_latex
    assert "inline comment" not in res.questions[0].content_latex
    assert res.total_points == 2.0


def test_parse_malformed_cases() -> None:
    with pytest.raises(LaTeXParseError, match="empty"):
        parse_latex_quiz("   ")

    with pytest.raises(LaTeXParseError, match="missing closing"):
        parse_latex_quiz(r"\begin{question} Unclosed \choice{A}{1} \choice{B}{2} \answer{A}")

    with pytest.raises(LaTeXParseError, match="does not match any choice key"):
        parse_latex_quiz(
            r"""
            \begin{question}
            Stem?
            \choice{A}{1}
            \choice{B}{2}
            \answer{Z}
            \end{question}
            """
        )

    with pytest.raises(LaTeXParseError, match="at least 2"):
        parse_latex_quiz(
            r"""
            \begin{question}
            Stem?
            \choice{A}{1}
            \answer{A}
            \end{question}
            """
        )
