'use client';

import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

interface Segment {
  type: 'text' | 'inline-math' | 'display-math' | 'tikz-svg' | 'tikz-raw';
  content: string;
}

const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1').replace(
  /\/api\/v1\/?$/,
  ''
);

/**
 * Splits text containing TikZ markers, $...$, and $$...$$ LaTeX delimiters and renders them.
 */
function tokenizeMath(input: string): Segment[] {
  const segments: Segment[] = [];
  const regex =
    /\[\[TIKZ_SVG:([^\]]+)\]\]|(\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\})|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }
    if (match[1] !== undefined) {
      segments.push({ type: 'tikz-svg', content: match[1] });
    } else if (match[2] !== undefined) {
      segments.push({ type: 'tikz-raw', content: match[2] });
    } else if (match[3] !== undefined) {
      segments.push({ type: 'display-math', content: match[3] });
    } else if (match[4] !== undefined) {
      segments.push({ type: 'inline-math', content: match[4] });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', content: input.slice(lastIndex) });
  }
  return segments;
}

export function MathText({ text, className = '' }: MathTextProps) {
  const segments = useMemo(() => tokenizeMath(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <span key={idx}>{seg.content}</span>;
        }
        if (seg.type === 'tikz-svg') {
          const src = seg.content.startsWith('http') ? seg.content : `${API_ORIGIN}${seg.content}`;
          return (
            <img
              key={idx}
              src={src}
              alt="TikZ Diagram"
              className="my-2 block max-h-72 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700"
            />
          );
        }
        if (seg.type === 'tikz-raw') {
          return (
            <details
              key={idx}
              className="my-2 rounded-lg border border-amber-300 bg-amber-50/70 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <summary className="cursor-pointer font-semibold">
                Hình vẽ TikZ (cần pdflatex + pdf2svg trên server để render SVG)
              </summary>
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-[11px]">
                {seg.content}
              </pre>
            </details>
          );
        }
        const html = katex.renderToString(seg.content, {
          displayMode: seg.type === 'display-math',
          throwOnError: false,
          strict: false,
        });
        return (
          <span
            key={idx}
            className={seg.type === 'display-math' ? 'my-2 block overflow-x-auto' : 'inline-block align-middle'}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
