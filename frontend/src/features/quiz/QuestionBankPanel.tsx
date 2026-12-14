'use client';

import React, { useEffect, useState } from 'react';
import { Download, FileUp, Shuffle, Sparkles, Trash2 } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { api } from '@/lib/api';
import type { GenerateVariantsResponse, QuestionBankItem, QuestionDifficulty } from '@/types';

interface QuestionBankPanelProps {
  classroomId: string;
  token: string;
  onQuizzesCreated: () => void;
}

export function QuestionBankPanel({
  classroomId,
  token,
  onQuizzesCreated,
}: QuestionBankPanelProps) {
  const [items, setItems] = useState<QuestionBankItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [subject, setSubject] = useState('Tổng hợp');
  const [chapter, setChapter] = useState('Chương 1');
  const [difficulty, setDifficulty] = useState<QuestionDifficulty>('MEDIUM');

  const [filterSubject, setFilterSubject] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState<QuestionDifficulty | ''>('');

  const [examTitle, setExamTitle] = useState('Đề kiểm tra tổng hợp');
  const [numVariants, setNumVariants] = useState(2);
  const [numQuestions, setNumQuestions] = useState(10);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(15);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);

  const [importing, setImporting] = useState(false);
  const [isDraggingImport, setIsDraggingImport] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<GenerateVariantsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadBank = async () => {
    try {
      const list = await api.listQuestionBank(token, classroomId, {
        subject: filterSubject.trim() || undefined,
        difficulty: filterDifficulty || undefined,
      });
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được ngân hàng câu hỏi');
    }
  };

  useEffect(() => {
    void loadBank();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classroomId, token, filterSubject, filterDifficulty]);

  const importTexFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.tex')) {
      setError('Chỉ hỗ trợ file định dạng .tex');
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const res = await api.importTexToBank(token, classroomId, subject, chapter, difficulty, file);
      setItems((prev) => [...res.items, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import .tex thất bại');
    } finally {
      setImporting(false);
    }
  };

  const handleImportTex = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await importTexFile(file);
    e.target.value = '';
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await api.deleteQuestionBankItem(token, id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xoá câu hỏi thất bại');
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const downloadTexFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/x-tex;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (createLiveQuizzes: boolean) => {
    setGenerating(true);
    setError(null);
    try {
      const res = await api.generateExamVariants(token, {
        classroom_id: classroomId,
        title: examTitle.trim() || 'Đề kiểm tra',
        question_ids: selectedIds.size > 0 ? Array.from(selectedIds) : undefined,
        subject: filterSubject.trim() || undefined,
        difficulty: filterDifficulty || null,
        num_questions: numQuestions,
        num_variants: numVariants,
        shuffle_questions: shuffleQuestions,
        shuffle_options: shuffleOptions,
        time_limit_seconds: Math.max(60, Math.round(timeLimitMinutes * 60)),
        create_live_quizzes: createLiveQuizzes,
      });
      setResult(res);
      if (createLiveQuizzes) {
        onQuizzesCreated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể trộn mã đề');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Import .tex into Question Bank */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDraggingImport(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDraggingImport(false);
        }}
        onDrop={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDraggingImport(false);
          const file = e.dataTransfer.files?.[0];
          if (file) await importTexFile(file);
        }}
        className={`rounded-xl border bg-white p-4 transition dark:bg-slate-900 ${
          isDraggingImport
            ? 'border-indigo-500 ring-2 ring-indigo-500/30'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        <h3 className="mb-3 text-sm font-bold">
          1. Nạp câu hỏi từ file .tex vào Ngân hàng (kéo thả hoặc chọn file)
        </h3>
        <div className="grid gap-2 sm:grid-cols-4">
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Môn học (VD: Vật lý)"
            className="rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
          />
          <input
            type="text"
            value={chapter}
            onChange={(e) => setChapter(e.target.value)}
            placeholder="Chương / Chuyên đề"
            className="rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
          />
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as QuestionDifficulty)}
            className="rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
          >
            <option value="EASY">Dễ (EASY)</option>
            <option value="MEDIUM">Trung bình (MEDIUM)</option>
            <option value="HARD">Khó (HARD)</option>
          </select>
          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
            <FileUp className="h-4 w-4" />
            {importing ? 'Đang nạp...' : 'Import .tex vào Kho'}
            <input type="file" accept=".tex" onChange={handleImportTex} className="hidden" />
          </label>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Question Bank List */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">
              2. Kho câu hỏi ({items.length} câu • Đã chọn {selectedIds.size})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                placeholder="Lọc theo môn..."
                className="w-32 rounded-lg border border-slate-300 bg-transparent px-2.5 py-1 text-xs dark:border-slate-700"
              />
              <select
                value={filterDifficulty}
                onChange={(e) => setFilterDifficulty(e.target.value as QuestionDifficulty | '')}
                className="rounded-lg border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
              >
                <option value="">Tất cả độ khó</option>
                <option value="EASY">EASY</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HARD">HARD</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.size === items.length ? new Set() : new Set(items.map((i) => i.id))
                  )
                }
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium dark:border-slate-700"
              >
                {selectedIds.size === items.length && items.length > 0 ? 'Bỏ chọn' : 'Chọn tất cả'}
              </button>
            </div>
          </div>

          {items.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Chưa có câu hỏi nào trong ngân hàng. Hãy import file .tex ở trên.
            </p>
          ) : (
            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs ${
                    selectedIds.has(item.id)
                      ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.has(item.id)}
                    onChange={() => toggleSelect(item.id)}
                    className="mt-1"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium dark:bg-slate-800">
                        {item.subject}
                      </span>
                      <span>{item.chapter}</span>
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                        {item.difficulty}
                      </span>
                      <span className="font-semibold text-emerald-600">
                        Đáp án: {item.correct_answer}
                      </span>
                    </div>
                    <MathText text={item.content_latex} className="text-xs leading-relaxed" />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                    title="Xoá câu hỏi"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Exam Shuffler Config */}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="flex items-center gap-1.5 text-sm font-bold">
            <Shuffle className="h-4 w-4 text-indigo-500" /> 3. Trộn mã đề tự động
          </h3>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-500">Tên đề thi</label>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Số mã đề</label>
              <input
                type="number"
                min={1}
                max={20}
                value={numVariants}
                onChange={(e) => setNumVariants(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">Số câu/đề</label>
              <input
                type="number"
                min={1}
                max={200}
                value={numQuestions}
                onChange={(e) => setNumQuestions(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500">
                Thời gian (phút)
              </label>
              <input
                type="number"
                min={1}
                max={180}
                value={timeLimitMinutes}
                onChange={(e) => setTimeLimitMinutes(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
              />
            </div>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
            />
            Trộn thứ tự câu hỏi
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={shuffleOptions}
              onChange={(e) => setShuffleOptions(e.target.checked)}
            />
            Trộn đáp án A/B/C/D (tự cập nhật đáp án đúng)
          </label>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={generating || items.length === 0}
              onClick={() => handleGenerate(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {generating ? 'Đang sinh đề...' : 'Sinh mã đề & Tạo Live Quiz'}
            </button>
            <button
              type="button"
              disabled={generating || items.length === 0}
              onClick={() => handleGenerate(false)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Sinh mã đề & Xem/Tải .tex
            </button>
          </div>

          {result && (
            <div className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50/70 p-2.5 dark:border-emerald-800 dark:bg-emerald-950/30">
              <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                <span>Đã sinh {result.variants.length} mã đề</span>
                <button
                  type="button"
                  onClick={() => downloadTexFile(`${result.title}-all-variants.tex`, result.combined_tex)}
                  className="underline"
                >
                  Tải gộp .tex
                </button>
              </div>
              <div className="space-y-1">
                {result.variants.map((v) => (
                  <div
                    key={v.variant_code}
                    className="flex items-center justify-between rounded bg-white px-2 py-1 text-[11px] dark:bg-slate-900"
                  >
                    <span>
                      Mã đề {v.variant_code} ({Object.keys(v.answer_key).length} câu)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTexFile(`${result.title}-ma-${v.variant_code}.tex`, v.tex_content)
                      }
                      className="font-semibold text-indigo-600 hover:underline"
                    >
                      Tải .tex
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
