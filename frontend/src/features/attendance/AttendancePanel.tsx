'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, Clock, RefreshCw, Users } from 'lucide-react';
import { api } from '@/lib/api';
import type { ClassroomAttendanceOverview } from '@/types';

interface AttendancePanelProps {
  classroomId: string;
  token: string;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Đang trong lớp';
  const d = new Date(iso);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return `${mins}p ${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}p`;
}

export function AttendancePanel({ classroomId, token }: AttendancePanelProps) {
  const [data, setData] = useState<ClassroomAttendanceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getClassroomAttendance(token, classroomId);
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu điểm danh');
    } finally {
      setLoading(false);
    }
  }, [classroomId, token]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Đang tải dữ liệu điểm danh...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
        {error || 'Không có dữ liệu điểm danh.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Bảng điểm danh lớp học (Chỉ Giảng viên)</h2>
          <p className="text-xs text-slate-500">
            Học viên tham gia trên {data.threshold_percentage}% thời lượng buổi học (tính từ lúc
            giảng viên vào đến lúc giảng viên rời lớp) sẽ được cộng 1 buổi điểm danh.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAttendance()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <CalendarCheck className="h-4 w-4 text-indigo-500" />
            Tổng số buổi học
          </div>
          <div className="mt-1 text-2xl font-bold">{data.total_sessions}</div>
          <div className="text-[11px] text-slate-400">
            Đã kết thúc: {data.total_ended_sessions} buổi
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Users className="h-4 w-4 text-emerald-500" />
            Học viên ghi nhận
          </div>
          <div className="mt-1 text-2xl font-bold">{data.student_summary.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Clock className="h-4 w-4 text-amber-500" />
            Điều kiện tính 1 buổi
          </div>
          <div className="mt-1 text-2xl font-bold">&gt; {data.threshold_percentage}%</div>
          <div className="text-[11px] text-slate-400">Thời gian có mặt / buổi</div>
        </div>
      </div>

      {/* Cumulative Attendance Summary Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
          Tổng hợp số buổi điểm danh tích lũy
        </div>
        {data.student_summary.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Chưa có học viên nào tham gia hoặc ghi danh trong lớp này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Học viên</th>
                  <th className="px-4 py-2.5 font-semibold">Email</th>
                  <th className="px-4 py-2.5 font-semibold">Số buổi điểm danh</th>
                  <th className="px-4 py-2.5 font-semibold">Tổng thời gian học</th>
                  <th className="px-4 py-2.5 font-semibold">Giờ vào gần nhất</th>
                  <th className="px-4 py-2.5 font-semibold">Giờ ra gần nhất</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.student_summary.map((stu) => (
                  <tr key={stu.student_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-medium">{stu.student_name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{stu.student_email}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                        {stu.attended_sessions_count} buổi
                      </span>
                      <span className="ml-1.5 text-slate-400">
                        / {stu.total_ended_sessions}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{formatDuration(stu.total_attended_seconds)}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {stu.latest_joined_at ? formatDateTime(stu.latest_joined_at) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {stu.latest_left_at ? formatDateTime(stu.latest_left_at) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-session detailed logs */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold">Lịch sử chi tiết từng buổi học</h3>
        {data.sessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            Chưa có buổi học nào được ghi nhận. Khi giảng viên vào phòng Live Room, buổi học sẽ tự
            động bắt đầu.
          </div>
        ) : (
          data.sessions.map((sess, idx) => (
            <div
              key={sess.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                <div className="flex items-center gap-2">
                  <span className="font-bold">Buổi #{data.sessions.length - idx}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      sess.status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {sess.status === 'ACTIVE' ? 'ĐANG DIỄN RA' : 'ĐÃ KẾT THÚC'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-slate-500">
                  <span>GV vào: {formatDateTime(sess.started_at)}</span>
                  <span>GV ra: {formatDateTime(sess.ended_at)}</span>
                  <span>Thời lượng: {formatDuration(sess.duration_seconds)}</span>
                </div>
              </div>

              {sess.students.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">
                  Chưa có học viên nào tham gia buổi học này.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Học viên</th>
                        <th className="px-4 py-2 font-semibold">Giờ vào (đầu tiên)</th>
                        <th className="px-4 py-2 font-semibold">Giờ ra (cuối cùng)</th>
                        <th className="px-4 py-2 font-semibold">Thời lượng tham gia</th>
                        <th className="px-4 py-2 font-semibold">Tỷ lệ</th>
                        <th className="px-4 py-2 font-semibold">Kết quả</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {sess.students.map((st) => (
                        <tr key={st.student_id}>
                          <td className="px-4 py-2 font-medium">
                            {st.student_name}
                            {st.logs.length > 1 && (
                              <span className="ml-1.5 text-[10px] text-slate-400">
                                ({st.logs.length} lượt vào/ra)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-slate-600 dark:text-slate-300">
                            {formatDateTime(st.first_joined_at)}
                          </td>
                          <td className="px-4 py-2 text-slate-600 dark:text-slate-300">
                            {formatDateTime(st.last_left_at)}
                          </td>
                          <td className="px-4 py-2">{formatDuration(st.attended_seconds)}</td>
                          <td className="px-4 py-2 font-semibold">{st.attendance_percentage}%</td>
                          <td className="px-4 py-2">
                            {sess.status === 'ACTIVE' ? (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                                Đang tính
                              </span>
                            ) : st.is_present ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                Đạt (+1 buổi)
                              </span>
                            ) : (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                Chưa đạt (≤70%)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
