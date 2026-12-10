import re
from typing import List, Optional, Tuple
import uuid
from app.schemas.quiz import LaTeXParseResponse, ParsedQuestionSchema, QuizOptionSchema


class LaTeXParseError(ValueError):
    """Raised when a .tex quiz file contains malformed syntax or missing required fields."""
    pass


def strip_latex_comments(source: str) -> str:
    """Remove unescaped LaTeX % comments while preserving escaped \\% characters."""
    lines = source.splitlines()
    cleaned_lines: List[str] = []
    for line in lines:
        result_chars: List[str] = []
        i = 0
        while i < len(line):
            ch = line[i]
            if ch == "\\" and i + 1 < len(line):
                result_chars.append(ch)
                result_chars.append(line[i + 1])
                i += 2
                continue
            if ch == "%":
                break
            result_chars.append(ch)
            i += 1
        cleaned_lines.append("".join(result_chars))
    return "\n".join(cleaned_lines)


def _extract_braced_arg(text: str, pos: int) -> Tuple[str, int]:
    """
    Extract a single brace-delimited argument {...} starting at or after pos.
    Properly handles nested braces (e.g., \\frac{\\pi}{3}) and escaped braces (\\{, \\}).
    Returns (inner_content, next_pos_after_closing_brace).
    """
    n = len(text)
    while pos < n and text[pos].isspace():
        pos += 1
    if pos >= n or text[pos] != "{":
        raise LaTeXParseError(f"Expected '{{' at position {pos}")

    depth = 0
    start_inner = pos + 1
    i = pos
    while i < n:
        ch = text[i]
        if ch == "\\" and i + 1 < n:
            i += 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[start_inner:i], i + 1
        i += 1

    raise LaTeXParseError(f"Unclosed '{{' starting at position {pos}")


def _extract_command_spans(
    body: str,
) -> Tuple[str, List[QuizOptionSchema], Optional[str], str]:
    """
    Parse a single question environment body into:
    (content_latex, options, correct_answer, explanation_latex).
    """
    options: List[QuizOptionSchema] = []
    correct_answer: Optional[str] = None
    explanation_parts: List[str] = []
    removals: List[Tuple[int, int]] = []

    cmd_pattern = re.compile(r"\\(choice|answer|explanation)(?![a-zA-Z])")
    idx = 0
    while idx < len(body):
        match = cmd_pattern.search(body, idx)
        if not match:
            break
        cmd_name = match.group(1)
        cmd_start = match.start()
        cursor = match.end()

        if cmd_name == "choice":
            key_raw, cursor = _extract_braced_arg(body, cursor)
            text_raw, cursor = _extract_braced_arg(body, cursor)
            key = key_raw.strip().upper()
            if not key:
                raise LaTeXParseError("Empty option key in \\choice{...}{...}")
            options.append(QuizOptionSchema(key=key, text_latex=text_raw.strip()))
            removals.append((cmd_start, cursor))
        elif cmd_name == "answer":
            ans_raw, cursor = _extract_braced_arg(body, cursor)
            correct_answer = ans_raw.strip().upper()
            removals.append((cmd_start, cursor))
        elif cmd_name == "explanation":
            exp_raw, cursor = _extract_braced_arg(body, cursor)
            explanation_parts.append(exp_raw.strip())
            removals.append((cmd_start, cursor))

        idx = cursor

    # Reconstruct content_latex by excluding extracted command spans
    content_chunks: List[str] = []
    last_pos = 0
    for start, end in removals:
        content_chunks.append(body[last_pos:start])
        last_pos = end
    content_chunks.append(body[last_pos:])

    content_latex = "".join(content_chunks).strip()
    explanation_latex = "\n".join(part for part in explanation_parts if part).strip()
    return content_latex, options, correct_answer, explanation_latex


def _parse_points(opt_str: Optional[str], question_num: int) -> float:
    """Parse optional [points=X] attribute on \\begin{question}."""
    if not opt_str:
        return 1.0
    m = re.search(r"points\s*=\s*([0-9]+(?:\.[0-9]+)?)", opt_str)
    if not m:
        raise LaTeXParseError(f"Question {question_num}: invalid option bracket '[{opt_str}]'")
    pts = float(m.group(1))
    if pts <= 0:
        raise LaTeXParseError(f"Question {question_num}: points must be positive, got {pts}")
    return pts


def parse_latex_quiz(source: str) -> LaTeXParseResponse:
    """
    Parse a VeloClass .tex quiz document into structured JSON.

    Supported syntax:
      \\begin{question}[points=1.0]
        Question stem with $math$ or $$display math$$
        \\choice{A}{Option A}
        \\choice{B}{Option B}
        \\answer{A}
        \\explanation{Optional step-by-step LaTeX explanation}
      \\end{question}
    """
    if not source or not source.strip():
        raise LaTeXParseError("LaTeX source is empty")

    cleaned = strip_latex_comments(source)

    # Detect optional section title
    detected_title: Optional[str] = None
    sec_match = re.search(r"\\section\*?\s*", cleaned)
    if sec_match:
        try:
            title_raw, _ = _extract_braced_arg(cleaned, sec_match.end())
            detected_title = title_raw.strip() or None
        except LaTeXParseError:
            pass

    begin_pattern = re.compile(r"\\begin\{question\}(?:\s*\[([^\]]*)\])?")
    end_marker = r"\end{question}"

    questions: List[ParsedQuestionSchema] = []
    search_pos = 0
    q_num = 0

    while True:
        begin_match = begin_pattern.search(cleaned, search_pos)
        if not begin_match:
            break
        q_num += 1
        body_start = begin_match.end()
        end_idx = cleaned.find(end_marker, body_start)
        if end_idx == -1:
            raise LaTeXParseError(f"Question {q_num}: missing closing \\end{{question}}")

        # Check for nested \begin{question} before \end{question}
        nested = begin_pattern.search(cleaned, body_start, end_idx)
        if nested:
            raise LaTeXParseError(f"Question {q_num}: nested \\begin{{question}} before \\end{{question}}")

        points = _parse_points(begin_match.group(1), q_num)
        body = cleaned[body_start:end_idx]

        content_latex, options, correct_answer, explanation_latex = _extract_command_spans(body)

        if not content_latex:
            raise LaTeXParseError(f"Question {q_num}: question content is empty")
        if len(options) < 2:
            raise LaTeXParseError(
                f"Question {q_num}: expected at least 2 \\choice options, found {len(options)}"
            )
        if not correct_answer:
            raise LaTeXParseError(f"Question {q_num}: missing \\answer{{...}}")

        option_keys = {opt.key for opt in options}
        if correct_answer not in option_keys:
            raise LaTeXParseError(
                f"Question {q_num}: \\answer{{{correct_answer}}} does not match any choice key {sorted(option_keys)}"
            )

        questions.append(
            ParsedQuestionSchema(
                question_id=str(uuid.uuid4()),
                content_latex=content_latex,
                options=options,
                correct_answer=correct_answer,
                explanation_latex=explanation_latex,
                points=points,
            )
        )
        search_pos = end_idx + len(end_marker)

    if not questions:
        raise LaTeXParseError("No \\begin{question}...\\end{question} blocks found in .tex file")

    total_points = round(sum(q.points for q in questions), 4)
    return LaTeXParseResponse(
        detected_title=detected_title,
        questions=questions,
        total_points=total_points,
    )
