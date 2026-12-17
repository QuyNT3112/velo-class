'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Layers,
  RotateCcw,
  Shuffle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { MathText } from '@/components/MathText';
import { api } from '@/lib/api';
import type { QuestionPublic, Quiz, StudyCheckResult } from '@/types';

interface QuizletStudyModeProps {
  quizzes: Quiz[];
  token: string;
}

interface CardOutcome {
  question: QuestionPublic;
  status: 'correct' | 'wrong' | 'timeout';
  selectedAnswer: string | null;
  correctAnswer?: string;
}

export function QuizletStudyMode({ quizzes, token }: QuizletStudyModeProps) {
  const [selectedQuizId, setSelectedQuizId] = useState<string>(quizzes[0]?.id || '');
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<number>(15);
  const [shuffleCards, setShuffleCards] = useState<boolean>(false);

  const [phase, setPhase] = useState<'SETUP' | 'STUDY' | 'SUMMARY'>('SETUP');
  const [deck, setDeck] = useState<QuestionPublic[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(15);
  const [checking, setChecking] = useState<boolean>(false);
  const [checkResult, setCheckResult] = useState<StudyCheckResult | null>(null);
  const [outcomes, setOutcomes] = useState<CardOutcome[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedQuizId && quizzes.length > 0) {
      setSelectedQuizId(quizzes[0].id);
    }
  }, [quizzes, selectedQuizId]);

  const activeQuiz = quizzes.find((q) => q.id === selectedQuizId) || null;
  const currentCard = deck[currentIndex] || null;

  const advanceToNextCard = useCallback(
    (nextOutcomes?: CardOutcome[]) => {
      const updated = nextOutcomes || outcomes;
      if (currentIndex + 1 >= deck.length) {
        setOutcomes(updated);
        setPhase('SUMMARY');
        return;
      }
      setCurrentIndex((i) => i + 1);
      setCheckResult(null);
      setTimeLeft(secondsPerQuestion);
    },
    [currentIndex, deck.length, outcomes, secondsPerQuestion]
  );

  // Per-question countdown timer; auto-next when time reaches 0 without an answer
  useEffect(() => {
    if (phase !== 'STUDY' || !currentCard || checkResult) return;
    if (timeLeft <= 0) {
      const timeoutOutcome: CardOutcome = {
        question: currentCard,
        status: 'timeout',
        selectedAnswer: null,
      };
      advanceToNextCard([...outcomes, timeoutOutcome]);
      return;
    }

    const timer = setTimeout(() => {
      setTimeLeft((t) => Math.max(0, t - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [phase, currentCard, checkResult, timeLeft, outcomes, advanceToNextCard]);

  const startDeck = (customQuestions?: QuestionPublic[]) => {
    if (!activeQuiz) return;
    const source = [...(customQuestions || activeQuiz.questions)];
    if (source.length === 0) {
      setError('Bộ đề này chưa có câu hỏi nào.');
      return;
    }
    if (shuffleCards) {
      for (let i = source.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [source[i], source[j]] = [source[j], source[i]];
      }
    }
    setError(null);
    setDeck(source);
    setCurrentIndex(0);
    setOutcomes([]);
    setCheckResult(null);
    setTimeLeft(Math.max(3, secondsPerQuestion));
    setPhase('STUDY');
  };

  const handleSelectOption = async (optionKey: string) => {
    if (!activeQuiz || !currentCard || checkResult || checking) return;
    setChecking(true);
    setError(null);
    try {
      const res = await api.studyCheckQuestion(token, activeQuiz.id, currentCard.id, optionKey);
      setCheckResult(res);
      setOutcomes((prev) => [
        ...prev,
        {
          question: currentCard,
          status: res.is_correct ? 'correct' : 'wrong',
          selectedAnswer: res.selected_answer,
          correctAnswer: res.correct_answer,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kiểm tra đáp án');
    } finally {
      setChecking(false);
    }
  };

  if (quizzes.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Chưa có đề trắc nghiệm nào trong lớp. Hãy upload file <code>.tex</code> ở tab{' '}
        <strong>Live Quizzes</strong> hoặc tạo từ <strong>Ngân hàng &amp; Trộn đề</strong> để học
        theo thẻ Quizlet.
      </div>
    );
  }

  if (phase === 'SETUP') {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Brain className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">Chế độ Thẻ học Quizlet (Flashcard Quiz)</h3>
            <p className="text-xs text-slate-500">
              Hiển thị lần lượt từng câu hỏi, hết giờ tự chuyển câu, bấm chọn hiện đáp án đúng màu
              xanh ngay lập tức để ghi nhớ kiến thức.
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Chọn bộ đề học tập
            </label>
            <select
              value={selectedQuizId}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              {quizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.questions.length} thẻ câu hỏi)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Thời gian làm mỗi câu (giây) — hết giờ tự động chuyển sang câu sau
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {[10, 15, 20, 30, 45, 60].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSecondsPerQuestion(sec)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    secondsPerQuestion === sec
                      ? 'bg-indigo-600 text-white shadow'
                      : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {sec}s
                </button>
              ))}
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700">
                <Clock className="h-3.5 w-3.5 text-amber-500" />
                <input
                  type="number"
                  min={3}
                  max={300}
                  value={secondsPerQuestion}
                  onChange={(e) => setSecondsPerQuestion(Math.max(3, Number(e.target.value) || 3))}
                  className="w-14 bg-transparent text-center font-semibold focus:outline-none"
                  aria-label="Số giây mỗi câu"
                />
                <span>giây</span>
              </div>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={shuffleCards}
              onChange={(e) => setShuffleCards(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-indigo-600"
            />
            <Shuffle className="h-3.5 w-3.5 text-slate-400" />
            Xáo trộn thứ tự các thẻ câu hỏi
          </label>

          <button
            type="button"
            onClick={() => startDeck()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-700"
          >
            <Layers className="h-4 w-4" />
            Bắt đầu học ({activeQuiz?.questions.length || 0} thẻ)
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'SUMMARY') {
    const correctCount = outcomes.filter((o) => o.status === 'correct').length;
    const wrongCount = outcomes.filter((o) => o.status === 'wrong').length;
    const timeoutCount = outcomes.filter((o) => o.status === 'timeout').length;
    const missedQuestions = outcomes
      .filter((o) => o.status !== 'correct')
      .map((o) => o.question);
    const accuracy = deck.length > 0 ? Math.round((correctCount / deck.length) * 100) : 0;

    return (
      <div className="mx-auto max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
            <Sparkles className="h-6 w-6" />
          </div>
          <h3 className="text-lg font-bold">Hoàn thành phiên học thẻ!</h3>
          <p className="text-xs text-slate-500">
            {activeQuiz?.title} • Tỷ lệ ghi nhớ: <strong>{accuracy}%</strong>
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
            <div className="text-2xl font-bold text-emerald-600">{correctCount}</div>
            <div className="text-xs text-emerald-700 dark:text-emerald-300">Đúng ngay</div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/40">
            <div className="text-2xl font-bold text-rose-600">{wrongCount}</div>
            <div className="text-xs text-rose-700 dark:text-rose-300">Chọn sai</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
            <div className="text-2xl font-bold text-amber-600">{timeoutCount}</div>
            <div className="text-xs text-amber-700 dark:text-amber-300">Hết giờ</div>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2">
          {missedQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => startDeck(missedQuestions)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Học lại câu chưa thuộc ({missedQuestions.length} câu)
            </button>
          )}
          <button
            type="button"
            onClick={() => startDeck()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Học lại từ đầu
          </button>
          <button
            type="button"
            onClick={() => setPhase('SETUP')}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Đổi cấu hình / Đề khác
          </button>
        </div>
      </div>
    );
  }

  // STUDY phase
  const progressPct = Math.max(0, Math.min(100, (timeLeft / secondsPerQuestion) * 100));
  const correctSoFar = outcomes.filter((o) => o.status === 'correct').length;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 text-xs">
          <span className="rounded-lg bg-indigo-100 px-2.5 py-1 font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            Thẻ {currentIndex + 1} / {deck.length}
          </span>
          <span className="font-semibold text-emerald-600">Đã thuộc: {correctSoFar}</span>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
              checkResult
                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                : timeLeft <= 3
                  ? 'animate-pulse bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                  : timeLeft <= 5
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {checkResult ? 'Đã tạm dừng' : `${timeLeft}s`}
          </div>
          <button
            type="button"
            onClick={() => setPhase('SETUP')}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Thoát
          </button>
        </div>
      </div>

      {/* Per-question timer progress bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className={`h-full transition-all duration-1000 ease-linear ${
            timeLeft <= 3 ? 'bg-rose-500' : timeLeft <= 5 ? 'bg-amber-500' : 'bg-emerald-500'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Flashcard */}
      {currentCard && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-md dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-5 text-base font-medium leading-relaxed">
            <MathText text={currentCard.content_latex} />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {currentCard.options.map((opt) => {
              const isCorrectOption =
                checkResult && opt.key.toUpperCase() === checkResult.correct_answer.toUpperCase();
              const isSelectedWrong =
                checkResult &&
                !checkResult.is_correct &&
                opt.key.toUpperCase() === checkResult.selected_answer.toUpperCase();

              let cardClass =
                'border-slate-200 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800';
              if (isCorrectOption) {
                cardClass =
                  'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-400/50 dark:bg-emerald-950/60 dark:text-emerald-100';
              } else if (isSelectedWrong) {
                cardClass =
                  'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100';
              }

              return (
                <button
                  key={opt.key}
                  type="button"
                  disabled={Boolean(checkResult) || checking}
                  onClick={() => void handleSelectOption(opt.key)}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left text-sm transition ${cardClass} disabled:cursor-default`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        isCorrectOption
                          ? 'bg-emerald-600 text-white'
                          : isSelectedWrong
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {opt.key}
                    </span>
                    <div className="pt-0.5">
                      <MathText text={opt.text_latex} />
                    </div>
                  </div>
                  {isCorrectOption && (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  )}
                  {isSelectedWrong && (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  )}
                </button>
              );
            })}
          </div>

          {checkResult && (
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div
                className={`rounded-xl p-3 text-xs ${
                  checkResult.is_correct
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                }`}
              >
                <div className="mb-1 font-bold">
                  {checkResult.is_correct
                    ? 'Chính xác! Hãy ghi nhớ kiến thức này:'
                    : `Đáp án đúng là ${checkResult.correct_answer}. Ghi nhớ kiến thức:`}
                </div>
                {checkResult.explanation_latex ? (
                  <MathText text={checkResult.explanation_latex} />
                ) : (
                  <span>Hãy ghi nhớ đáp án đúng là {checkResult.correct_answer}.</span>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => advanceToNextCard()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow hover:bg-indigo-700"
                >
                  {currentIndex + 1 >= deck.length ? 'Xem tổng kết' : 'Câu tiếp theo'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
