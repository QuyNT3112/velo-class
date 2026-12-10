'use client';

import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Clock, Target } from 'lucide-react';
import { api } from '@/lib/api';
import type { ClassAnalytics } from '@/types';

interface InstructorInsightsProps {
  classroomId: string;
  token: string;
  initialData?: ClassAnalytics;
}

export function InstructorInsights({
  classroomId,
  token,
  initialData,
}: InstructorInsightsProps) {
  const [data, setData] = useState<ClassAnalytics | null>(initialData || null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialData) return;
    setLoading(true);
    api
      .getClassAnalytics(token, classroomId)
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'))
      .finally(() => setLoading(false));
  }, [classroomId, token, initialData]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Querying Lakehouse Gold layer...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
        {error || 'No analytics data available.'}
      </div>
    );
  }

  const maxInteractions = Math.max(
    1,
    ...data.engagement_timeline.map((b) => b.active_interactions)
  );

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Activity className="h-4 w-4 text-indigo-500" /> Tracked Sessions
          </div>
          <div className="mt-2 text-2xl font-extrabold">{data.total_sessions}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <BarChart3 className="h-4 w-4 text-emerald-500" /> Avg Engagement Score
          </div>
          <div className="mt-2 text-2xl font-extrabold">{data.avg_engagement_score}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <AlertTriangle className="h-4 w-4 text-rose-500" /> At-Risk Student Alerts
          </div>
          <div className="mt-2 text-2xl font-extrabold text-rose-600">
            {data.at_risk_students.length}
          </div>
        </div>
      </div>

      {/* 1. Engagement Timeline Chart (5-min buckets) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-3 text-sm font-bold">
          Engagement Timeline (Active Interactions per 5-Minute Bucket)
        </h3>
        {data.engagement_timeline.length === 0 ? (
          <p className="text-xs text-slate-400">No telemetry buckets recorded yet.</p>
        ) : (
          <div className="flex h-44 items-end gap-2 overflow-x-auto pt-4">
            {data.engagement_timeline.map((bucket) => {
              const heightPct = Math.max(8, Math.round((bucket.active_interactions / maxInteractions) * 100));
              return (
                <div
                  key={bucket.bucket_start}
                  className="flex min-w-[44px] flex-1 flex-col items-center gap-1"
                  title={`${bucket.bucket_start}: ${bucket.active_interactions} events (${bucket.unique_users} users)`}
                >
                  <span className="text-[10px] font-semibold text-slate-500">
                    {bucket.active_interactions}
                  </span>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className="w-full rounded-t-md bg-indigo-500 transition-all hover:bg-indigo-600"
                  />
                  <span className="truncate text-[10px] text-slate-400">
                    {bucket.bucket_start.slice(11)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* 2. Quiz Item Analysis */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-1.5 text-sm font-bold">
            <Target className="h-4 w-4 text-indigo-500" /> Quiz Item Analysis
          </div>
          {data.quiz_item_analysis.length === 0 ? (
            <p className="text-xs text-slate-400">No quiz response facts yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="py-2">Question</th>
                    <th className="py-2">Accuracy</th>
                    <th className="py-2">Avg Time</th>
                    <th className="py-2">Difficulty</th>
                  </tr>
                </thead>
                <tbody>
                  {data.quiz_item_analysis.map((item) => (
                    <tr
                      key={`${item.quiz_id}-${item.question_id}`}
                      className="border-b border-slate-100 dark:border-slate-800/60"
                    >
                      <td className="py-2 font-medium">
                        {item.quiz_title} • Q{item.order_index + 1}
                      </td>
                      <td className="py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            item.accuracy_rate >= 70
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : item.accuracy_rate >= 50
                              ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {item.accuracy_rate}%
                        </span>
                      </td>
                      <td className="py-2">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-400" /> {item.avg_time_seconds}s
                        </span>
                      </td>
                      <td className="py-2 text-slate-500">{item.difficulty_index}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 3. At-Risk Student Alerts */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center gap-1.5 text-sm font-bold">
            <AlertTriangle className="h-4 w-4 text-rose-500" /> At-Risk Student Alerts
          </div>
          {data.at_risk_students.length === 0 ? (
            <p className="text-xs text-slate-400">No students flagged at risk.</p>
          ) : (
            <div className="space-y-2">
              {data.at_risk_students.map((stu) => (
                <div
                  key={stu.user_id}
                  className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-xs dark:border-rose-900/50 dark:bg-rose-950/30"
                >
                  <div>
                    <div className="font-semibold">{stu.full_name}</div>
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      {stu.risk_reason}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <div>Eng: {stu.engagement_score}</div>
                    <div>Quiz: {stu.avg_quiz_accuracy}%</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
