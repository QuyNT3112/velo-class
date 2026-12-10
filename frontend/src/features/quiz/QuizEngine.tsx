'use client';

import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, FileUp, Trophy, XCircle } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { api } from '@/lib/api';
import type { LeaderboardEntry, QuestionPublic, QuestionReview, Quiz, QuizSubmission, User } from '@/types';

function isQuestionReview(q: QuestionPublic | QuestionReview): q is QuestionReview {
  return 'correct_answer' in q && 'explanation_latex' in q;
}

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
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleUploadTex = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const created = await api.uploadTexQuiz(token, classroomId, file, '', 'LIVE', 300);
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

  const handleStartQuiz = (q: Quiz) => {
    setSelectedQuiz(q);
    setAnswers({});
    setSubmission(null);
    setTimeLeft(q.time_limit_seconds);
    api.getLeaderboard(token, q.id).then(setLeaderboard).catch(() => {});
  };

  const handleSubmit = async () => {
    if (!selectedQuiz) return;
    setError(null);
    try {
      const result = await api.submitQuiz(token, selectedQuiz.id, answers);
      setSubmission(result);
      const lb = await api.getLeaderboard(token, selectedQuiz.id);
      setLeaderboard(lb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quiz');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-base font-bold">LaTeX-to-Interactive Quiz Engine</h2>
          <p className="text-xs text-slate-500">
            Upload a <code>.tex</code> file to generate KaTeX-rendered quizzes with auto-grading
          </p>
        </div>
        {currentUser.role === 'INSTRUCTOR' && (
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
            <FileUp className="h-4 w-4" />
            {uploading ? 'Parsing .tex...' : 'Upload .tex Quiz'}
            <input type="file" accept=".tex" onChange={handleUploadTex} className="hidden" />
          </label>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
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
                    Score: {submission.score} / {submission.max_score}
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
    </div>
  );
}
