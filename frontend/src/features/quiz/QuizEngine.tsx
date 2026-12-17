'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileUp,
  RefreshCw,
  Trophy,
  Users,
  XCircle,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { QuestionBankPanel } from './QuestionBankPanel';
import { QuizletStudyMode } from './QuizletStudyMode';
import { api } from '@/lib/api';
import type {
  LeaderboardEntry,
  MemberSubmissionDetail,
  QuestionPublic,
  QuestionReview,
  Quiz,
  QuizSubmission,
  User,
} from '@/types';

function isQuestionReview(q: QuestionPublic | QuestionReview): q is QuestionReview {
  return 'correct_answer' in q && 'explanation_latex' in q;
}

const VELOCLASS_TEX_TEMPLATE = `\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[vietnamese]{babel}
\\usepackage{amsmath,amssymb}

% ============================================================================
% MẪU ĐỀ TRẮC NGHIỆM CHUẨN VELOCLASS (.tex)
% Hướng dẫn nhanh:
% - Mỗi câu hỏi đặt trong: \\begin{question}[points=1.0] ... \\end{question}
% - Các lựa chọn: \\choice{A}{Nội dung A} \\choice{B}{...} \\choice{C}{...} \\choice{D}{...}
% - Đáp án đúng: \\answer{A}
% - Lời giải chi tiết (hỗ trợ KaTeX): \\explanation{...}
% - Công thức toán inline: $...$, công thức khối: $$...$$
% - Dùng \\% nếu muốn hiển thị ký tự phần trăm (vì % là comment trong LaTeX)
% ============================================================================

\\begin{document}

\\section*{BÀI KIỂM TRA TRẮC NGHIỆM MẪU}

\\begin{question}[points=1.0]
Một vật nhỏ dao động điều hòa theo phương trình $x = 5\\cos\\left(4\\pi t + \\frac{\\pi}{3}\\right)$ (cm). Tần số góc và pha ban đầu của dao động lần lượt là:
\\choice{A}{$\\omega = 4\\pi \\text{ rad/s}$ và $\\varphi = \\frac{\\pi}{3} \\text{ rad}$}
\\choice{B}{$\\omega = 2 \\text{ Hz}$ và $\\varphi = -\\frac{\\pi}{3} \\text{ rad}$}
\\choice{C}{$\\omega = 4\\pi \\text{ rad/s}$ và $\\varphi = 5 \\text{ rad}$}
\\choice{D}{$\\omega = 5 \\text{ rad/s}$ và $\\varphi = \\frac{\\pi}{3} \\text{ rad}$}
\\answer{A}
\\explanation{So sánh với phương trình tổng quát $x = A\\cos(\\omega t + \\varphi)$, ta có biên độ $A = 5\\text{ cm}$, tần số góc $\\omega = 4\\pi\\text{ rad/s}$ và pha ban đầu $\\varphi = \\frac{\\pi}{3}\\text{ rad}$.}
\\end{question}

\\begin{question}[points=1.5]
Tính giá trị của tích phân xác định sau:
$$I = \\int_{0}^{\\frac{\\pi}{2}} \\sin^2(x)\\cos(x)\\,dx$$
\\choice{A}{$\\frac{1}{2}$}
\\choice{B}{$\\frac{1}{3}$}
\\choice{C}{$\\frac{1}{4}$}
\\choice{D}{$1$}
\\answer{B}
\\explanation{Đặt $u = \\sin(x) \\Rightarrow du = \\cos(x)\\,dx$. Đổi cận: $x = 0 \\Rightarrow u = 0$; $x = \\frac{\\pi}{2} \\Rightarrow u = 1$. Khi đó:
$$I = \\int_{0}^{1} u^2\\,du = \\left.\\frac{u^3}{3}\\right|_{0}^{1} = \\frac{1}{3}$$}
\\end{question}

\\begin{question}[points=1.0]
Trong giao thoa sóng cơ học với hai nguồn kết hợp cùng pha $S_1, S_2$ có bước sóng $\\lambda$. Điều kiện để một điểm $M$ cách hai nguồn những khoảng $d_1, d_2$ dao động với biên độ cực đại là:
\\choice{A}{$d_2 - d_1 = \\left(k + \\frac{1}{2}\\right)\\lambda$ với $k \\in \\mathbb{Z}$}
\\choice{B}{$d_2 - d_1 = k\\frac{\\lambda}{2}$ với $k \\in \\mathbb{Z}$}
\\choice{C}{$d_2 - d_1 = k\\lambda$ với $k \\in \\mathbb{Z}$}
\\choice{D}{$d_2 + d_1 = k\\lambda$ với $k \\in \\mathbb{Z}$}
\\answer{C}
\\explanation{Hai nguồn cùng pha nên cực đại giao thoa xuất hiện tại các điểm có hiệu đường đi bằng một số nguyên lần bước sóng: $d_2 - d_1 = k\\lambda$ ($k \\in \\mathbb{Z}$).}
\\end{question}

\\end{document}
`;

interface QuizEngineProps {
  classroomId: string;
  token: string;
  currentUser: User;
  initialQuizzes?: Quiz[];
}

export function QuizEngine({ classroomId, token, currentUser, initialQuizzes }: QuizEngineProps) {
  const [quizzes, setQuizzes] = useState<Quiz[]>(initialQuizzes || []);
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submission, setSubmission] = useState<QuizSubmission | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [memberSubmissions, setMemberSubmissions] = useState<MemberSubmissionDetail[]>([]);
  const [expandedSubmissionId, setExpandedSubmissionId] = useState<string | null>(null);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(15);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'QUIZZES' | 'QUIZLET' | 'BANK'>('QUIZZES');
  const [isDraggingTex, setIsDraggingTex] = useState(false);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    const preventBrowserFileDrop = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener('dragover', preventBrowserFileDrop);
    window.addEventListener('drop', preventBrowserFileDrop);
    return () => {
      window.removeEventListener('dragover', preventBrowserFileDrop);
      window.removeEventListener('drop', preventBrowserFileDrop);
    };
  }, []);

  useEffect(() => {
    if (!initialQuizzes) {
      api.listQuizzes(token, classroomId).then(setQuizzes).catch(() => {});
    }
  }, [classroomId, token, initialQuizzes]);

  useEffect(() => {
    if (!selectedQuiz || submission || timeLeft <= 0) return;
    const timer = setInterval(() => setTimeLeft((t) => Math.max(0, t - 1)), 1000);
    return () => clearInterval(timer);
  }, [selectedQuiz, submission, timeLeft]);

  const handleDownloadTemplate = () => {
    const blob = new Blob([VELOCLASS_TEX_TEMPLATE], { type: 'text/x-tex;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'veloclass-quiz-template.tex';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const uploadTexFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.tex')) {
      setError('Chỉ hỗ trợ file định dạng .tex');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const timeLimitSeconds = Math.max(60, Math.round(timeLimitMinutes * 60));
      const created = await api.uploadTexQuiz(
        token,
        classroomId,
        file,
        '',
        'LIVE',
        timeLimitSeconds
      );
      setQuizzes((prev) => [created, ...prev]);
      setSelectedQuiz(created);
      setTimeLeft(created.time_limit_seconds);
      setSubmission(null);
      setAnswers({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse .tex file');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadTex = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadTexFile(file);
    e.target.value = '';
  };

  const handleTexDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (currentUser.role !== 'INSTRUCTOR' || subTab !== 'QUIZZES') return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    setIsDraggingTex(true);
  };

  const handleTexDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect =
        currentUser.role === 'INSTRUCTOR' && subTab === 'QUIZZES' ? 'copy' : 'none';
    }
  };

  const handleTexDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (currentUser.role !== 'INSTRUCTOR' || subTab !== 'QUIZZES') return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingTex(false);
    }
  };

  const handleTexDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (currentUser.role !== 'INSTRUCTOR' || subTab !== 'QUIZZES') return;
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingTex(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await uploadTexFile(file);
    }
  };

  const loadMemberSubmissions = async (quizId: string) => {
    if (currentUser.role !== 'INSTRUCTOR') return;
    setLoadingSubmissions(true);
    try {
      const list = await api.getQuizSubmissions(token, quizId);
      setMemberSubmissions(list);
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const handleStartQuiz = (q: Quiz) => {
    setSelectedQuiz(q);
    setAnswers({});
    setSubmission(null);
    setExpandedSubmissionId(null);
    setTimeLeft(q.time_limit_seconds);
    api.getLeaderboard(token, q.id).then(setLeaderboard).catch(() => {});
    void loadMemberSubmissions(q.id);
  };

  const handleSubmit = async () => {
    if (!selectedQuiz) return;
    setError(null);
    try {
      const result = await api.submitQuiz(token, selectedQuiz.id, answers);
      setSubmission(result);
      const lb = await api.getLeaderboard(token, selectedQuiz.id);
      setLeaderboard(lb);
      void loadMemberSubmissions(selectedQuiz.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quiz');
    }
  };

  return (
    <div
      onDragEnter={handleTexDragEnter}
      onDragOver={handleTexDragOver}
      onDragLeave={handleTexDragLeave}
      onDrop={handleTexDrop}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-bold">LaTeX-to-Interactive Quiz Engine</h2>
          <p className="text-xs text-slate-500">
            Upload a <code>.tex</code> file to generate KaTeX-rendered quizzes with auto-grading
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1 text-xs dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSubTab('QUIZZES')}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                subTab === 'QUIZZES' ? 'bg-white shadow dark:bg-slate-900' : 'text-slate-500'
              }`}
            >
              Live Quizzes
            </button>
            <button
              type="button"
              onClick={() => setSubTab('QUIZLET')}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                subTab === 'QUIZLET' ? 'bg-white shadow dark:bg-slate-900' : 'text-slate-500'
              }`}
            >
              Thẻ học Quizlet
            </button>
            {currentUser.role === 'INSTRUCTOR' && (
              <button
                type="button"
                onClick={() => setSubTab('BANK')}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  subTab === 'BANK' ? 'bg-white shadow dark:bg-slate-900' : 'text-slate-500'
                }`}
              >
                Ngân hàng &amp; Trộn đề
              </button>
            )}
          </div>
          {currentUser.role === 'INSTRUCTOR' && (
            <>
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-amber-500" />
              <span>Thời gian:</span>
              <input
                type="number"
                min={1}
                max={180}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Math.max(1, Number(e.target.value) || 1))}
                className="w-12 rounded border border-slate-300 bg-transparent px-1.5 py-0.5 text-center text-xs font-semibold dark:border-slate-600"
                aria-label="Thời gian làm bài (phút)"
              />
              <span>phút</span>
            </label>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-4 w-4" />
              Download .tex Template
            </button>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
              <FileUp className="h-4 w-4" />
              {uploading ? 'Parsing .tex...' : 'Upload .tex Quiz'}
              <input type="file" accept=".tex" onChange={handleUploadTex} className="hidden" />
            </label>
            </>
          )}
        </div>
      </div>

      {subTab === 'QUIZLET' ? (
        <QuizletStudyMode quizzes={quizzes} token={token} />
      ) : subTab === 'BANK' && currentUser.role === 'INSTRUCTOR' ? (
        <QuestionBankPanel
          classroomId={classroomId}
          token={token}
          onQuizzesCreated={() => {
            api.listQuizzes(token, classroomId).then(setQuizzes).catch(() => {});
            setSubTab('QUIZZES');
          }}
        />
      ) : (
        <>

      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {currentUser.role === 'INSTRUCTOR' && (
        <label
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center text-xs transition ${
            isDraggingTex
              ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
              : 'border-slate-300 bg-white text-slate-500 hover:border-indigo-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/40'
          }`}
        >
          <FileUp className="mb-1.5 h-5 w-5 text-indigo-500" />
          <span className="font-semibold">
            {uploading
              ? 'Đang phân tích file .tex...'
              : isDraggingTex
                ? 'Thả file .tex vào đây để tạo đề thi'
                : 'Kéo thả file .tex vào đây hoặc bấm để chọn đề thi'}
          </span>
          <span className="mt-0.5 text-[11px] text-slate-400">
            Hỗ trợ câu hỏi LaTeX, KaTeX và hình vẽ TikZ
          </span>
          <input type="file" accept=".tex" onChange={handleUploadTex} className="hidden" />
        </label>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Quiz List */}
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Available Quizzes ({quizzes.length})
          </h3>
          {quizzes.length === 0 ? (
            <p className="text-xs text-slate-400">No quizzes uploaded yet.</p>
          ) : (
            quizzes.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => handleStartQuiz(q)}
                className={`w-full rounded-lg border p-3 text-left transition ${
                  selectedQuiz?.id === q.id
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="text-sm font-semibold">{q.title}</div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                  <span>{q.questions.length} questions</span>
                  <span>•</span>
                  <span>{q.mode}</span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Active Quiz / Review */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          {!selectedQuiz ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Select a quiz from the left or upload a <code>.tex</code> file to begin.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <h3 className="text-base font-bold">{selectedQuiz.title}</h3>
                {!submission ? (
                  <div className="flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <Clock className="h-3.5 w-3.5" />
                    {Math.floor(timeLeft / 60)}:{String(timeLeft % 60).padStart(2, '0')}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    <Award className="h-4 w-4" />
                    Đúng{' '}
                    {
                      submission.review.filter(
                        (item) =>
                          (answers[item.id] || '').toUpperCase() ===
                          item.correct_answer.toUpperCase()
                      ).length
                    }{' '}
                    / {submission.review.length} câu ({submission.score} / {submission.max_score} đ)
                  </div>
                )}
              </div>

              <div className="space-y-5">
                {(submission ? submission.review : selectedQuiz.questions).map((q, idx) => {
                  const chosen = answers[q.id];
                  const reviewItem = isQuestionReview(q) ? q : null;

                  return (
                    <div key={q.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold">Question {idx + 1}</span>
                        <span>{q.points} pts</span>
                      </div>
                      <div className="mb-3 text-sm leading-relaxed">
                        <MathText text={q.content_latex} />
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.options.map((opt) => {
                          const isSelected = chosen === opt.key;
                          const isCorrect = reviewItem?.correct_answer === opt.key;
                          let style =
                            'border-slate-200 hover:border-indigo-400 dark:border-slate-700';
                          if (reviewItem) {
                            if (isCorrect) {
                              style = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40';
                            } else if (isSelected && !isCorrect) {
                              style = 'border-rose-500 bg-rose-50 dark:bg-rose-950/40';
                            }
                          } else if (isSelected) {
                            style = 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40';
                          }

                          return (
                            <button
                              key={opt.key}
                              type="button"
                              disabled={Boolean(submission)}
                              onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.key }))}
                              className={`flex items-center gap-2 rounded-lg border p-2.5 text-left text-sm transition ${style}`}
                            >
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold dark:bg-slate-700">
                                {opt.key}
                              </span>
                              <span className="flex-1">
                                <MathText text={opt.text_latex} />
                              </span>
                              {reviewItem && isCorrect && (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              )}
                              {reviewItem && isSelected && !isCorrect && (
                                <XCircle className="h-4 w-4 text-rose-600" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {reviewItem && reviewItem.explanation_latex && (
                        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/70">
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                            Explanation:{' '}
                          </span>
                          <MathText text={reviewItem.explanation_latex} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {!submission && (
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Submit Quiz &amp; View Solutions
                </button>
              )}

              {currentUser.role === 'INSTRUCTOR' && (
                <div className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Users className="h-4 w-4 text-indigo-500" />
                      Kết quả làm bài của từng thành viên ({memberSubmissions.length} lượt nộp)
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadMemberSubmissions(selectedQuiz.id)}
                      className="flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingSubmissions ? 'animate-spin' : ''}`} />
                      Làm mới
                    </button>
                  </div>
                  {memberSubmissions.length === 0 ? (
                    <p className="text-xs text-slate-400">Chưa có thành viên nào nộp bài cho đề này.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {memberSubmissions.map((m, idx) => {
                        const isExpanded = expandedSubmissionId === m.submission_id;
                        return (
                          <div
                            key={m.submission_id}
                            className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold">
                                  #{idx + 1} {m.full_name}
                                </span>{' '}
                                <span className="text-[11px] text-slate-400">({m.email})</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                  Đúng {m.correct_count} / {m.total_questions} câu ({m.score} / {m.max_score} đ)
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedSubmissionId(isExpanded ? null : m.submission_id)
                                  }
                                  className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                                >
                                  {isExpanded ? 'Ẩn chi tiết' : 'Xem chi tiết'}
                                </button>
                              </div>
                            </div>
                            {isExpanded && (
                              <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2 dark:border-slate-800">
                                {m.details.map((d) => (
                                  <span
                                    key={d.question_id}
                                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                                      d.is_correct
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                    }`}
                                  >
                                    Câu {d.order_index + 1}: {d.selected_answer || '—'}{' '}
                                    {d.is_correct ? '✓' : `✗ (Đúng: ${d.correct_answer})`}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {leaderboard.length > 0 && (
                <div className="mt-4 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold">
                    <Trophy className="h-4 w-4 text-amber-500" /> Instant Leaderboard
                  </div>
                  <div className="space-y-1 text-xs">
                    {leaderboard.map((entry, idx) => (
                      <div key={`${entry.student_id}-${idx}`} className="flex justify-between">
                        <span>
                          #{idx + 1} {entry.student_name}
                        </span>
                        <span className="font-semibold">
                          {entry.score} / {entry.max_score}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
