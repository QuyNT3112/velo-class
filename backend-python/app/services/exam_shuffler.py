from pathlib import Path
import random
import shutil
import subprocess
import tempfile
from typing import Any, Dict, List, Optional, Tuple


def shuffle_question_options(
    options: List[Dict[str, Any]],
    correct_answer: str,
    rng: random.Random,
) -> Tuple[List[Dict[str, Any]], str]:
    """
    Shuffle option texts while preserving option keys (A, B, C, D...) in order,
    and remap `correct_answer` to the new key.
    """
    if len(options) <= 1:
        return [dict(o) for o in options], correct_answer

    keys = [str(o["key"]).strip().upper() for o in options]
    texts = [str(o["text_latex"]) for o in options]
    target_upper = correct_answer.strip().upper()

    paired = [(k == target_upper, text) for k, text in zip(keys, texts)]
    rng.shuffle(paired)

    new_options: List[Dict[str, Any]] = []
    new_correct = target_upper
    for key, (is_correct, text) in zip(keys, paired):
        new_options.append({"key": key, "text_latex": text})
        if is_correct:
            new_correct = key

    return new_options, new_correct


def render_variant_tex(
    title: str,
    variant_code: str,
    shuffled_questions: List[Dict[str, Any]],
) -> str:
    """Render a shuffled exam variant into a VeloClass-compatible .tex document."""
    lines: List[str] = [
        r"\documentclass[12pt,a4paper]{article}",
        r"\usepackage[utf8]{inputenc}",
        r"\usepackage[vietnamese]{babel}",
        r"\usepackage{amsmath,amssymb}",
        "",
        r"\begin{document}",
        "",
        f"\\section*{{{title} --- MÃ ĐỀ {variant_code}}}",
        "",
    ]

    answer_summary: List[str] = []
    for idx, q in enumerate(shuffled_questions, start=1):
        lines.append(f"\\begin{{question}}[points={q['points']}]")
        lines.append(q["content_latex"])
        for opt in q["options"]:
            lines.append(f"\\choice{{{opt['key']}}}{{{opt['text_latex']}}}")
        lines.append(f"\\answer{{{q['correct_answer']}}}")
        if q.get("explanation_latex"):
            lines.append(f"\\explanation{{{q['explanation_latex']}}}")
        lines.append(r"\end{question}")
        lines.append("")
        answer_summary.append(f"Câu {idx}: {q['correct_answer']}")

    lines.append(f"% BẢNG ĐÁP ÁN MÃ ĐỀ {variant_code}: " + " | ".join(answer_summary))
    lines.append(r"\end{document}")
    return "\n".join(lines)


def compile_tex_to_pdf(tex_content: str) -> Optional[bytes]:
    """Compile a .tex document into PDF bytes using pdflatex if available on PATH."""
    pdflatex = shutil.which("pdflatex")
    if not pdflatex:
        return None

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        tex_file = tmp / "exam.tex"
        pdf_file = tmp / "exam.pdf"
        tex_file.write_text(tex_content, encoding="utf-8")
        try:
            proc = subprocess.run(
                [pdflatex, "-interaction=nonstopmode", "-halt-on-error", "exam.tex"],
                cwd=tmp,
                capture_output=True,
                timeout=30,
                check=False,
            )
            if proc.returncode != 0 or not pdf_file.exists():
                return None
            return pdf_file.read_bytes()
        except (subprocess.SubprocessError, OSError):
            return None
