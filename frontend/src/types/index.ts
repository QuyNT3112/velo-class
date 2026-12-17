export type UserRole = 'INSTRUCTOR' | 'STUDENT';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface Classroom {
  id: string;
  title: string;
  description: string;
  invite_code: string;
  instructor_id: string;
  created_at: string;
}

export interface QuizOption {
  key: string;
  text_latex: string;
}

export interface QuestionPublic {
  id: string;
  order_index: number;
  content_latex: string;
  options: QuizOption[];
  points: number;
}

export interface QuestionReview extends QuestionPublic {
  correct_answer: string;
  explanation_latex: string;
}

export interface Quiz {
  id: string;
  classroom_id: string;
  title: string;
  mode: 'LIVE' | 'HOMEWORK';
  time_limit_seconds: number;
  is_active: boolean;
  created_by: string;
  created_at: string;
  questions: QuestionPublic[];
}

export interface QuizSubmission {
  id: string;
  quiz_id: string;
  student_id: string;
  score: number;
  max_score: number;
  submitted_at: string;
  review: QuestionReview[];
}

export interface LeaderboardEntry {
  student_id: string;
  student_name: string;
  score: number;
  max_score: number;
  submitted_at: string;
}

export interface DocumentItem {
  id: string;
  classroom_id: string;
  module_name: string;
  title: string;
  file_path: string;
  content_type: string;
  uploaded_by: string;
  created_at: string;
}

export interface DocumentComment {
  id: string;
  document_id: string;
  author_id: string;
  author_name: string;
  author_role: UserRole;
  parent_id: string | null;
  content: string;
  upvotes: number;
  is_verified_answer: boolean;
  created_at: string;
  replies: DocumentComment[];
}

export interface Participant {
  socketId: string;
  userId: string;
  fullName: string;
  role: UserRole;
  audioEnabled: boolean;
  videoEnabled: boolean;
  isScreenSharing: boolean;
  screenStreamId?: string | null;
  engagementScore: number;
  breakoutRoomId: string | null;
}

export type AnnotationTool =
  | 'pen'
  | 'highlighter'
  | 'laser'
  | 'rect'
  | 'circle'
  | 'arrow'
  | 'text'
  | 'eraser';

export interface CanvasStroke {
  id: string;
  tool: AnnotationTool;
  color: string;
  width: number;
  points: number[];
  text?: string;
  authorId?: string;
  createdAt?: number;
}

export interface ChatMessage {
  id: string;
  mode: 'PUBLIC' | 'PRIVATE';
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  targetUserId?: string;
  content: string;
  timestamp: number;
}

export interface FloatingReaction {
  id: string;
  userId: string;
  fullName: string;
  emoji: string;
  xPercent: number;
}

export interface HandRaiseItem {
  userId: string;
  fullName: string;
  raisedAt: number;
}

export interface ActivePoll {
  id: string;
  question: string;
  options: string[];
  counts: Record<string, number>;
}

export interface EngagementBucket {
  bucket_start: string;
  active_interactions: number;
  unique_users: number;
}

export interface QuizItemMetric {
  quiz_id: string;
  quiz_title: string;
  question_id: string;
  order_index: number;
  accuracy_rate: number;
  avg_time_seconds: number;
  difficulty_index: number;
  attempts: number;
}

export interface AtRiskStudentAlert {
  user_id: string;
  full_name: string;
  avg_active_minutes: number;
  avg_quiz_accuracy: number;
  engagement_score: number;
  risk_reason: string;
}

export interface ClassAnalytics {
  class_id: string;
  total_sessions: number;
  avg_engagement_score: number;
  engagement_timeline: EngagementBucket[];
  quiz_item_analysis: QuizItemMetric[];
  at_risk_students: AtRiskStudentAlert[];
}

export type QuestionDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface QuestionBankItem {
  id: string;
  classroom_id: string;
  subject: string;
  chapter: string;
  difficulty: QuestionDifficulty;
  content_latex: string;
  options: QuizOption[];
  correct_answer: string;
  explanation_latex: string;
  points: number;
  created_by: string;
  created_at: string;
}

export interface GeneratedVariant {
  variant_code: string;
  quiz_id?: string | null;
  answer_key: Record<string, string>;
  tex_content: string;
}

export interface GenerateVariantsResponse {
  title: string;
  question_count: number;
  pdf_available: boolean;
  variants: GeneratedVariant[];
  combined_tex: string;
}

export interface MemberAnswerDetail {
  question_id: string;
  order_index: number;
  selected_answer: string;
  correct_answer: string;
  is_correct: boolean;
  points: number;
}

export interface MemberSubmissionDetail {
  submission_id: string;
  student_id: string;
  full_name: string;
  email: string;
  correct_count: number;
  total_questions: number;
  score: number;
  max_score: number;
  submitted_at: string;
  details: MemberAnswerDetail[];
}

export interface AttendanceInterval {
  id: string;
  joined_at: string;
  left_at: string | null;
  duration_seconds: number;
}

export interface SessionStudentAttendance {
  student_id: string;
  student_name: string;
  student_email: string;
  first_joined_at: string;
  last_left_at: string | null;
  attended_seconds: number;
  attendance_percentage: number;
  is_present: boolean;
  logs: AttendanceInterval[];
}

export interface ClassSessionAttendance {
  id: string;
  classroom_id: string;
  instructor_id: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  status: 'ACTIVE' | 'ENDED';
  students: SessionStudentAttendance[];
}

export interface StudentAttendanceSummary {
  student_id: string;
  student_name: string;
  student_email: string;
  attended_sessions_count: number;
  total_ended_sessions: number;
  total_attended_seconds: number;
  latest_joined_at: string | null;
  latest_left_at: string | null;
}

export interface ClassroomAttendanceOverview {
  classroom_id: string;
  threshold_percentage: number;
  total_sessions: number;
  total_ended_sessions: number;
  student_summary: StudentAttendanceSummary[];
  sessions: ClassSessionAttendance[];
}

export interface StudyCheckResult {
  question_id: string;
  selected_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation_latex: string;
}
