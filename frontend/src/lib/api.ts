import { useAuthStore } from '@/store/useAuthStore';
import type {
  ClassAnalytics,
  Classroom,
  ClassroomAttendanceOverview,
  DocumentComment,
  DocumentItem,
  GenerateVariantsResponse,
  LeaderboardEntry,
  MemberSubmissionDetail,
  QuestionBankItem,
  QuestionDifficulty,
  Quiz,
  QuizSubmission,
  StudyCheckResult,
  TokenResponse,
  UserRole,
} from '@/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  const { refreshToken, setSession, logout } = useAuthStore.getState();
  if (!refreshToken) {
    logout();
    return null;
  }

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        logout();
        return null;
      }
      const data = (await res.json()) as TokenResponse;
      setSession(data.user, data.access_token, data.refresh_token);
      return data.access_token;
    } catch {
      logout();
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const buildHeaders = (authToken?: string | null) => {
    const headers = new Headers(options.headers);
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return headers;
  };

  let res = await fetch(`${API_BASE}${path}`, { ...options, headers: buildHeaders(token) });

  if (res.status === 401 && token && path !== '/auth/refresh') {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      res = await fetch(`${API_BASE}${path}`, { ...options, headers: buildHeaders(newToken) });
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(errBody.detail || `Request failed (${res.status})`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  register: (email: string, full_name: string, password: string, role: UserRole) =>
    request<TokenResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, full_name, password, role }),
    }),

  login: (email: string, password: string) =>
    request<TokenResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  listClassrooms: (token: string) => request<Classroom[]>('/classrooms', {}, token),

  createClassroom: (token: string, title: string, description: string) =>
    request<Classroom>(
      '/classrooms',
      { method: 'POST', body: JSON.stringify({ title, description }) },
      token
    ),

  joinClassroom: (token: string, invite_code: string) =>
    request<Classroom>(
      '/classrooms/join',
      { method: 'POST', body: JSON.stringify({ invite_code }) },
      token
    ),

  listQuizzes: (token: string, classroomId: string) =>
    request<Quiz[]>(`/quizzes/classroom/${classroomId}`, {}, token),

  uploadTexQuiz: (
    token: string,
    classroomId: string,
    file: File,
    title: string,
    mode: 'LIVE' | 'HOMEWORK',
    timeLimitSeconds: number
  ) => {
    const form = new FormData();
    form.append('classroom_id', classroomId);
    form.append('title', title);
    form.append('mode', mode);
    form.append('time_limit_seconds', String(timeLimitSeconds));
    form.append('file', file);
    return request<Quiz>('/quizzes/upload', { method: 'POST', body: form }, token);
  },

  submitQuiz: (token: string, quizId: string, answers: Record<string, string>) =>
    request<QuizSubmission>(
      `/quizzes/${quizId}/submit`,
      { method: 'POST', body: JSON.stringify({ answers }) },
      token
    ),

  getLeaderboard: (token: string, quizId: string) =>
    request<LeaderboardEntry[]>(`/quizzes/${quizId}/leaderboard`, {}, token),

  getQuizSubmissions: (token: string, quizId: string) =>
    request<MemberSubmissionDetail[]>(`/quizzes/${quizId}/submissions`, {}, token),

  listDocuments: (token: string, classroomId: string) =>
    request<DocumentItem[]>(`/documents/classroom/${classroomId}`, {}, token),

  uploadDocument: (token: string, classroomId: string, title: string, moduleName: string, file: File) => {
    const form = new FormData();
    form.append('classroom_id', classroomId);
    form.append('title', title);
    form.append('module_name', moduleName);
    form.append('file', file);
    return request<DocumentItem>('/documents/upload', { method: 'POST', body: form }, token);
  },

  getDocumentDownloadUrl: (documentId: string) => `${API_BASE}/documents/${documentId}/download`,

  deleteDocument: (token: string, documentId: string) =>
    request<void>(`/documents/${documentId}`, { method: 'DELETE' }, token),

  listComments: (token: string, documentId: string) =>
    request<DocumentComment[]>(`/documents/${documentId}/comments`, {}, token),

  createComment: (token: string, documentId: string, content: string, parentId?: string) =>
    request<DocumentComment>(
      `/documents/${documentId}/comments`,
      { method: 'POST', body: JSON.stringify({ content, parent_id: parentId ?? null }) },
      token
    ),

  upvoteComment: (token: string, commentId: string) =>
    request<DocumentComment>(`/documents/comments/${commentId}/upvote`, { method: 'POST' }, token),

  verifyComment: (token: string, commentId: string, verified: boolean) =>
    request<DocumentComment>(
      `/documents/comments/${commentId}/verify?verified=${verified}`,
      { method: 'POST' },
      token
    ),

  getClassAnalytics: (token: string, classId: string) =>
    request<ClassAnalytics>(`/analytics/class/${classId}`, {}, token),

  importTexToBank: (
    token: string,
    classroomId: string,
    subject: string,
    chapter: string,
    difficulty: QuestionDifficulty,
    file: File
  ) => {
    const form = new FormData();
    form.append('classroom_id', classroomId);
    form.append('subject', subject);
    form.append('chapter', chapter);
    form.append('difficulty', difficulty);
    form.append('file', file);
    return request<{ imported_count: number; items: QuestionBankItem[] }>(
      '/question-bank/import-tex',
      { method: 'POST', body: form },
      token
    );
  },

  listQuestionBank: (
    token: string,
    classroomId: string,
    filters?: { subject?: string; chapter?: string; difficulty?: QuestionDifficulty | '' }
  ) => {
    const params = new URLSearchParams();
    if (filters?.subject) params.set('subject', filters.subject);
    if (filters?.chapter) params.set('chapter', filters.chapter);
    if (filters?.difficulty) params.set('difficulty', filters.difficulty);
    const qs = params.toString();
    return request<QuestionBankItem[]>(
      `/question-bank/classroom/${classroomId}${qs ? `?${qs}` : ''}`,
      {},
      token
    );
  },

  deleteQuestionBankItem: (token: string, itemId: string) =>
    request<void>(`/question-bank/${itemId}`, { method: 'DELETE' }, token),

  generateExamVariants: (
    token: string,
    payload: {
      classroom_id: string;
      title: string;
      question_ids?: string[];
      subject?: string;
      chapter?: string;
      difficulty?: QuestionDifficulty | null;
      num_questions: number;
      num_variants: number;
      shuffle_questions: boolean;
      shuffle_options: boolean;
      time_limit_seconds?: number;
      create_live_quizzes: boolean;
    }
  ) =>
    request<GenerateVariantsResponse>(
      '/question-bank/generate-variants',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getClassroomAttendance: (token: string, classroomId: string) =>
    request<ClassroomAttendanceOverview>(`/attendance/classroom/${classroomId}`, {}, token),

  studyCheckQuestion: (
    token: string,
    quizId: string,
    questionId: string,
    selectedAnswer: string
  ) =>
    request<StudyCheckResult>(
      `/quizzes/${quizId}/study-check`,
      {
        method: 'POST',
        body: JSON.stringify({ question_id: questionId, selected_answer: selectedAnswer }),
      },
      token
    ),
};
