import hashlib
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from typing import Optional
from app.core.config import get_settings

TIKZ_PATTERN = re.compile(
    r"\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}",
    re.MULTILINE,
)


def is_tikz_toolchain_available() -> bool:
    """Return True when pdflatex and either pdf2svg or dvisvgm are available on PATH."""
    has_pdflatex = shutil.which("pdflatex") is not None
    has_svg_tool = (shutil.which("pdf2svg") is not None) or (shutil.which("dvisvgm") is not None)
    return has_pdflatex and has_svg_tool


def get_tikz_cache_dir() -> Path:
    settings = get_settings()
    cache_dir = Path(settings.LOCAL_STORAGE_PATH) / "tikz"
    cache_dir.mkdir(parents=True, exist_ok=True)
    return cache_dir


def compile_tikz_to_svg_file(tikz_code: str) -> Optional[str]:
    """
    Compile a single \\begin{tikzpicture}...\\end{tikzpicture} block into a cached .svg file.
    Returns the <sha256>.svg filename if successful (or already cached), else None.
    """
    digest = hashlib.sha256(tikz_code.strip().encode("utf-8")).hexdigest()[:24]
    filename = f"{digest}.svg"
    target_path = get_tikz_cache_dir() / filename
    if target_path.exists():
        return filename

    pdflatex = shutil.which("pdflatex")
    pdf2svg = shutil.which("pdf2svg")
    dvisvgm = shutil.which("dvisvgm")
    if not pdflatex or (not pdf2svg and not dvisvgm):
        return None

    standalone_tex = (
        "\\documentclass[tikz,border=2pt]{standalone}\n"
        "\\usepackage[utf8]{inputenc}\n"
        "\\usepackage{amsmath,amssymb}\n"
        "\\begin{document}\n"
        f"{tikz_code}\n"
        "\\end{document}\n"
    )

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        tex_file = tmp / "diagram.tex"
        pdf_file = tmp / "diagram.pdf"
        svg_file = tmp / "diagram.svg"
        tex_file.write_text(standalone_tex, encoding="utf-8")

        try:
            proc = subprocess.run(
                [pdflatex, "-interaction=nonstopmode", "-halt-on-error", "diagram.tex"],
                cwd=tmp,
                capture_output=True,
                timeout=20,
                check=False,
            )
            if proc.returncode != 0 or not pdf_file.exists():
                return None

            if pdf2svg:
                svg_proc = subprocess.run(
                    [pdf2svg, str(pdf_file), str(svg_file)],
                    cwd=tmp,
                    capture_output=True,
                    timeout=15,
                    check=False,
                )
            else:
                svg_proc = subprocess.run(
                    [dvisvgm, "--pdf", str(pdf_file), "-o", str(svg_file)],
                    cwd=tmp,
                    capture_output=True,
                    timeout=15,
                    check=False,
                )

            if svg_proc.returncode != 0 or not svg_file.exists():
                return None

            target_path.write_bytes(svg_file.read_bytes())
            return filename
        except (subprocess.SubprocessError, OSError):
            return None


def compile_tikz_blocks(text: str, api_prefix: str = "/api/v1") -> str:
    """
    Replace compiled tikzpicture blocks with [[TIKZ_SVG:<url>]] markers.
    If the TeX toolchain is unavailable or compilation fails, preserve the original TikZ block.
    """
    if "\\begin{tikzpicture}" not in text:
        return text

    def _replace(match: re.Match[str]) -> str:
        raw_block = match.group(0)
        svg_name = compile_tikz_to_svg_file(raw_block)
        if not svg_name:
            return raw_block
        return f"[[TIKZ_SVG:{api_prefix}/quizzes/tikz/{svg_name}]]"

    return TIKZ_PATTERN.sub(_replace, text)
