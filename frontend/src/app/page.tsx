'use client';

import React, { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  FileText,
  GraduationCap,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Sun,
  Video,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useClassroomStore } from '@/store/useClassroomStore';
import { ClassroomStage } from '@/features/classroom/ClassroomStage';
import { DualChatPanel } from '@/features/classroom/DualChatPanel';
import { QuizEngine } from '@/features/quiz/QuizEngine';
import { DocumentHub } from '@/features/documents/DocumentHub';
import { InstructorInsights } from '@/features/analytics/InstructorInsights';
import { AttendancePanel } from '@/features/attendance/AttendancePanel';
import type {
  ActivePoll,
  CanvasStroke,
  ChatMessage,
  Classroom,
  HandRaiseItem,
  Participant,
  UserRole,
} from '@/types';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export default function HomePage() {
  const { user, accessToken, setSession, logout } = useAuthStore();
  const roomStore = useClassroomStore();

  const [darkMode, setDarkMode] = useState(false);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('INSTRUCTOR');
  const [authError, setAuthError] = useState<string | null>(null);

  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [activeClassroom, setActiveClassroom] = useState<Classroom | null>(null);
  const [activeTab, setActiveTab] = useState<
    'CLASSROOM' | 'QUIZZES' | 'DOCUMENTS' | 'ANALYTICS' | 'ATTENDANCE'
  >('CLASSROOM');
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadPublicCount, setUnreadPublicCount] = useState(0);
  const [latestChatToast, setLatestChatToast] = useState<{
    id: string;
    senderName: string;
    content: string;
    isPrivate: boolean;
  } | null>(null);

  const chatOpenRef = useRef(chatOpen);
  const activeTabRef = useRef(activeTab);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  chatOpenRef.current = chatOpen;
  activeTabRef.current = activeTab;

  useEffect(() => {
    if (chatOpen && activeTab === 'CLASSROOM') {
      setUnreadPublicCount(0);
      setLatestChatToast(null);
    }
  }, [chatOpen, activeTab]);

  const [newClassTitle, setNewClassTitle] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    if (!accessToken) return;
    api.listClassrooms(accessToken).then(setClassrooms).catch(() => {});
  }, [accessToken]);

  // Connect Socket.io when entering an active classroom
  useEffect(() => {
    if (!activeClassroom || !user) return;
    const sock = io(SOCKET_URL, { transports: ['websocket'] });
    setSocket(sock);

    sock.on('connect', () => {
      sock.emit('room:join', {
        roomId: activeClassroom.id,
        user: { userId: user.id, fullName: user.full_name, role: user.role },
      });
    });

    sock.on(
      'room:state',
      (state: {
        participants: Participant[];
        strokes: CanvasStroke[];
        allowStudentDraw: boolean;
        handRaiseQueue: HandRaiseItem[];
        activePoll: ActivePoll | null;
      }) => {
        roomStore.setParticipants(state.participants);
        roomStore.setStrokes(state.strokes);
        roomStore.setAllowStudentDraw(state.allowStudentDraw);
        roomStore.setHandRaiseQueue(state.handRaiseQueue);
        roomStore.setActivePoll(state.activePoll);
      }
    );

    sock.on('room:participant-joined', (p: Participant) => roomStore.addParticipant(p));
    sock.on('room:participant-left', ({ socketId }: { socketId: string }) =>
      roomStore.removeParticipant(socketId)
    );
    sock.on(
      'media:participant-updated',
      ({
        socketId,
        audioEnabled,
        videoEnabled,
      }: {
        socketId: string;
        audioEnabled: boolean;
        videoEnabled: boolean;
      }) => roomStore.updateParticipant(socketId, { audioEnabled, videoEnabled })
    );
    sock.on(
      'screen:share-started',
      ({ socketId, streamId }: { socketId: string; streamId?: string | null }) =>
        roomStore.updateParticipant(socketId, {
          isScreenSharing: true,
          screenStreamId: streamId ?? null,
        })
    );
    sock.on('screen:share-stopped', ({ socketId }: { socketId: string }) =>
      roomStore.updateParticipant(socketId, { isScreenSharing: false, screenStreamId: null })
    );
    sock.on('canvas:stroke', (stroke: CanvasStroke) => roomStore.addStroke(stroke));
    sock.on('canvas:sync', ({ strokes }: { strokes: CanvasStroke[] }) =>
      roomStore.setStrokes(strokes)
    );
    sock.on('canvas:cleared', () => roomStore.setStrokes([]));
    sock.on('canvas:permission-updated', ({ allowStudentDraw }: { allowStudentDraw: boolean }) =>
      roomStore.setAllowStudentDraw(allowStudentDraw)
    );
    sock.on('chat:public', (msg: ChatMessage) => {
      roomStore.addPublicMessage(msg);
      if (msg.senderId !== user.id && (!chatOpenRef.current || activeTabRef.current !== 'CLASSROOM')) {
        setUnreadPublicCount((c) => c + 1);
        setLatestChatToast({
          id: msg.id,
          senderName: msg.senderName,
          content: msg.content,
          isPrivate: false,
        });
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setLatestChatToast(null), 4000);
      }
    });
    sock.on('chat:private', (msg: ChatMessage) => {
      roomStore.addPrivateMessage(msg, user.id);
      if (msg.senderId !== user.id && (!chatOpenRef.current || activeTabRef.current !== 'CLASSROOM')) {
        setLatestChatToast({
          id: msg.id,
          senderName: msg.senderName,
          content: msg.content,
          isPrivate: true,
        });
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setLatestChatToast(null), 4000);
      }
    });
    sock.on('hand:queue-updated', (q: HandRaiseItem[]) => roomStore.setHandRaiseQueue(q));
    sock.on('poll:updated', (poll: ActivePoll) => roomStore.setActivePoll(poll));
    sock.on('poll:closed', () => roomStore.setActivePoll(null));
    sock.on('breakout:announcement', ({ message }: { message: string }) =>
      roomStore.setBreakoutAnnouncement(message)
    );
    sock.on('reaction:received', (r: { id: string; userId: string; fullName: string; emoji: string }) => {
      roomStore.addReaction({ ...r, xPercent: 15 + Math.random() * 70 });
      setTimeout(() => roomStore.removeReaction(r.id), 2500);
    });

    return () => {
      sock.emit('room:leave');
      sock.disconnect();
      roomStore.resetRoom();
      setSocket(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClassroom?.id, user?.id]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res =
        authMode === 'LOGIN'
          ? await api.login(email, password)
          : await api.register(email, fullName, password, role);
      setSession(res.user, res.access_token, res.refresh_token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    }
  };

  const [classroomError, setClassroomError] = useState<string | null>(null);

  const handleCreateClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (!newClassTitle.trim()) {
      setClassroomError('Vui lòng nhập tên lớp học vào ô "New classroom title..." trước khi bấm Create.');
      return;
    }
    setClassroomError(null);
    setCreatingClass(true);
    try {
      const created = await api.createClassroom(
        accessToken,
        newClassTitle.trim(),
        'Live VeloClass Room'
      );
      setClassrooms((prev) => [created, ...prev]);
      setNewClassTitle('');
    } catch (err) {
      setClassroomError(err instanceof Error ? err.message : 'Không thể tạo lớp học');
    } finally {
      setCreatingClass(false);
    }
  };

  const handleJoinClassroom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !joinCode.trim()) return;
    setClassroomError(null);
    try {
      const joined = await api.joinClassroom(accessToken, joinCode.trim());
      setClassrooms((prev) => (prev.some((c) => c.id === joined.id) ? prev : [joined, ...prev]));
      setJoinCode('');
    } catch (err) {
      setClassroomError(err instanceof Error ? err.message : 'Không thể tham gia lớp học');
    }
  };

  const handleExitClassroom = () => {
    setActiveClassroom(null);
    setChatOpen(false);
    setActiveTab('CLASSROOM');
    setUnreadPublicCount(0);
    setLatestChatToast(null);
  };

  if (!user || !accessToken) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-7 w-7 text-indigo-600" />
              <span className="text-xl font-extrabold tracking-tight">VeloClass</span>
            </div>
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <div className="mb-5 flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setAuthMode('LOGIN')}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold ${
                authMode === 'LOGIN' ? 'bg-white shadow dark:bg-slate-900' : ''
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('REGISTER')}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold ${
                authMode === 'REGISTER' ? 'bg-white shadow dark:bg-slate-900' : ''
              }`}
            >
              Create Account
            </button>
          </div>

          {authError && (
            <div className="mb-4 rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authMode === 'REGISTER' && (
              <>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="INSTRUCTOR">Instructor (Teacher)</option>
                  <option value="STUDENT">Student</option>
                </select>
              </>
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {authMode === 'LOGIN' ? 'Sign In to VeloClass' : 'Register & Enter'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Top Navbar */}
      <header className="border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleExitClassroom}
              className="flex items-center gap-2 rounded-lg px-1 py-0.5 transition hover:opacity-80"
              title="Về trang chủ (Danh sách lớp học)"
            >
              <GraduationCap className="h-6 w-6 text-indigo-600" />
              <span className="text-lg font-extrabold">VeloClass</span>
            </button>
            {activeClassroom && (
              <>
                <span className="max-w-[240px] truncate whitespace-nowrap rounded-full bg-indigo-100 px-3 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                  {activeClassroom.title} • Code: {activeClassroom.invite_code}
                </span>
                <button
                  type="button"
                  onClick={handleExitClassroom}
                  className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  title="Rời lớp học hiện tại để chọn lớp khác"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Rời lớp
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {activeClassroom && (
              <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab('CLASSROOM')}
                  className={`flex items-center gap-1 rounded-md px-3 py-1 ${
                    activeTab === 'CLASSROOM' ? 'bg-white shadow dark:bg-slate-900' : ''
                  }`}
                >
                  <Video className="h-3.5 w-3.5" /> Live Room
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('QUIZZES')}
                  className={`flex items-center gap-1 rounded-md px-3 py-1 ${
                    activeTab === 'QUIZZES' ? 'bg-white shadow dark:bg-slate-900' : ''
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" /> LaTeX Quizzes
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('DOCUMENTS')}
                  className={`flex items-center gap-1 rounded-md px-3 py-1 ${
                    activeTab === 'DOCUMENTS' ? 'bg-white shadow dark:bg-slate-900' : ''
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" /> Documents
                </button>
                {user.role === 'INSTRUCTOR' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('ANALYTICS')}
                    className={`flex items-center gap-1 rounded-md px-3 py-1 ${
                      activeTab === 'ANALYTICS' ? 'bg-white shadow dark:bg-slate-900' : ''
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" /> Insights
                  </button>
                )}
                {user.role === 'INSTRUCTOR' && activeClassroom.instructor_id === user.id && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('ATTENDANCE')}
                    className={`flex items-center gap-1 rounded-md px-3 py-1 ${
                      activeTab === 'ATTENDANCE' ? 'bg-white shadow dark:bg-slate-900' : ''
                    }`}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" /> Điểm danh
                  </button>
                )}
              </div>
            )}

            <span className="text-xs text-slate-500">
              {user.full_name} ({user.role})
            </span>
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveClassroom(null);
                logout();
              }}
              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              aria-label="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4">
        {!activeClassroom ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-xl font-bold">Your Classrooms</h1>
              {user.role === 'INSTRUCTOR' ? (
                <form onSubmit={handleCreateClassroom} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newClassTitle}
                    onChange={(e) => {
                      setNewClassTitle(e.target.value);
                      if (classroomError) setClassroomError(null);
                    }}
                    placeholder="New classroom title..."
                    className="rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <button
                    type="submit"
                    disabled={creatingClass}
                    className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" /> {creatingClass ? 'Creating...' : 'Create'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleJoinClassroom} className="flex gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder="Enter invite code..."
                    className="rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white"
                  >
                    Join Class
                  </button>
                </form>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {classroomError && (
                <div className="col-span-full rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                  {classroomError}
                </div>
              )}
              {classrooms.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
                  <GraduationCap className="mx-auto h-10 w-10 text-indigo-500" />
                  <h2 className="mt-3 text-base font-bold">
                    {user.role === 'INSTRUCTOR'
                      ? 'No classrooms yet — create your first class to unlock all features'
                      : 'No enrolled classrooms yet'}
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                    {user.role === 'INSTRUCTOR'
                      ? 'Once inside a classroom, you can use Live Room (Video, Screen Share, Canvas Drawing, Chat, Polls, Breakout Rooms), LaTeX Quizzes, Documents, and Instructor Insights.'
                      : 'Ask your instructor for an 8-character invite code and enter it above to join.'}
                  </p>
                  {user.role === 'INSTRUCTOR' && (
                    <button
                      type="button"
                      onClick={async () => {
                        setClassroomError(null);
                        try {
                          const created = await api.createClassroom(
                            accessToken,
                            'Class 101 — Interactive Room',
                            'Interactive VeloClass Room'
                          );
                          setClassrooms((prev) => [created, ...prev]);
                          setActiveClassroom(created);
                        } catch (err) {
                          setClassroomError(
                            err instanceof Error ? err.message : 'Không thể tạo lớp học mẫu'
                          );
                        }
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Plus className="h-4 w-4" /> Quick Create Sample Class &amp; Enter
                    </button>
                  )}
                </div>
              ) : (
                classrooms.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div>
                      <h2 className="text-base font-bold">{c.title}</h2>
                      <p className="mt-1 text-xs text-slate-500">Invite Code: {c.invite_code}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveClassroom(c)}
                      className="mt-4 rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Enter Classroom
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : activeTab === 'CLASSROOM' ? (
          <div className={`grid gap-4 ${chatOpen ? 'lg:grid-cols-4' : 'grid-cols-1'}`}>
            <div className={chatOpen ? 'lg:col-span-3' : 'w-full'}>
              <ClassroomStage
                roomId={activeClassroom.id}
                currentUser={user}
                socket={socket}
                chatOpen={chatOpen}
                onToggleChat={() => setChatOpen((prev) => !prev)}
                unreadChatCount={
                  unreadPublicCount +
                  Object.values(roomStore.unreadPrivateByUser).reduce((a, b) => a + b, 0)
                }
              />
            </div>
            {chatOpen && (
              <div className="h-[620px]">
                <DualChatPanel roomId={activeClassroom.id} currentUser={user} socket={socket} />
              </div>
            )}
          </div>
        ) : activeTab === 'QUIZZES' ? (
          <QuizEngine classroomId={activeClassroom.id} token={accessToken} currentUser={user} />
        ) : activeTab === 'DOCUMENTS' ? (
          <DocumentHub classroomId={activeClassroom.id} token={accessToken} currentUser={user} />
        ) : activeTab === 'ATTENDANCE' &&
          user.role === 'INSTRUCTOR' &&
          activeClassroom.instructor_id === user.id ? (
          <AttendancePanel classroomId={activeClassroom.id} token={accessToken} />
        ) : (
          <InstructorInsights classroomId={activeClassroom.id} token={accessToken} />
        )}
      </main>

      {/* Floating Mini Chat Notification Icon */}
      {activeClassroom && (
        <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2">
          {latestChatToast && (!chatOpen || activeTab !== 'CLASSROOM') && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('CLASSROOM');
                setChatOpen(true);
                setLatestChatToast(null);
              }}
              className="max-w-xs rounded-xl border border-indigo-200 bg-white px-3 py-2 text-left shadow-lg transition hover:border-indigo-400 dark:border-indigo-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                <span className="truncate">{latestChatToast.senderName}</span>
                <span className="rounded bg-indigo-50 px-1 py-0.5 text-[9px] dark:bg-indigo-950/60">
                  {latestChatToast.isPrivate ? 'Riêng tư' : 'Lớp học'}
                </span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-xs text-slate-700 dark:text-slate-200">
                {latestChatToast.content}
              </p>
            </button>
          )}

          {(() => {
            const totalUnread =
              unreadPublicCount +
              Object.values(roomStore.unreadPrivateByUser).reduce((a, b) => a + b, 0);
            return (
              <button
                type="button"
                onClick={() => {
                  if (activeTab !== 'CLASSROOM') {
                    setActiveTab('CLASSROOM');
                    setChatOpen(true);
                  } else {
                    setChatOpen((prev) => !prev);
                  }
                }}
                aria-label="Mở hộp thoại chat"
                title="Chat lớp học"
                className={`relative flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition ${
                  totalUnread > 0
                    ? 'bg-indigo-600 text-white ring-4 ring-indigo-500/30 hover:bg-indigo-700'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <MessageSquare className="h-5 w-5" />
                {totalUnread > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow">
                    {totalUnread > 99 ? '99+' : totalUnread}
                  </span>
                )}
              </button>
            );
          })()}
        </div>
      )}
    </div>
  );
}
