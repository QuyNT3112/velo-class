import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MathText } from '@/components/MathText';
import { QuizEngine } from '@/features/quiz/QuizEngine';
import { DualChatPanel } from '@/features/classroom/DualChatPanel';
import { InstructorInsights } from '@/features/analytics/InstructorInsights';
import { useClassroomStore } from '@/store/useClassroomStore';
import { api } from '@/lib/api';
import type { Quiz, User } from '@/types';

const mockUser: User = {
  id: 'stu-1',
  email: 'student@veloclass.io',
  full_name: 'Minh Tran',
  role: 'STUDENT',
  created_at: new Date().toISOString(),
};

const sampleQuiz: Quiz = {
  id: 'quiz-1',
  classroom_id: 'cls-1',
  title: 'Dao động cơ học',
  mode: 'LIVE',
  time_limit_seconds: 120,
  is_active: true,
  created_by: 'prof-1',
  created_at: new Date().toISOString(),
  questions: [
    {
      id: 'q1',
      order_index: 0,
      content_latex: 'Phương trình $x = 5\\cos(4\\pi t + \\frac{\\pi}{3})$. Tần số góc là:',
      options: [
        { key: 'A', text_latex: '$\\omega = 4\\pi$' },
        { key: 'B', text_latex: '$\\omega = 2$' },
      ],
      points: 1.0,
    },
  ],
};

describe('VeloClass Frontend Suite', () => {
  beforeEach(() => {
    useClassroomStore.getState().resetRoom();
  });

  it('renders inline and display LaTeX formulas using KaTeX', () => {
    const { container } = render(
      <MathText text="Tích phân: $$I = \\int_0^{\\pi/2} \\sin^2(x)\\cos(x)dx$$ và $\\omega = 4\\pi$" />
    );
    expect(container.querySelectorAll('.katex').length).toBe(2);
  });

  it('handles quiz selection, answer choice, and auto-graded submission review', async () => {
    const submitSpy = vi.spyOn(api, 'submitQuiz').mockResolvedValue({
      id: 'sub-1',
      quiz_id: 'quiz-1',
      student_id: 'stu-1',
      score: 1.0,
      max_score: 1.0,
      submitted_at: new Date().toISOString(),
      review: [
        {
          ...sampleQuiz.questions[0],
          correct_answer: 'A',
          explanation_latex: 'So sánh với $x = A\\cos(\\omega t + \\varphi)$.',
        },
      ],
    });
    vi.spyOn(api, 'getLeaderboard').mockResolvedValue([]);

    render(
      <QuizEngine
        classroomId="cls-1"
        token="fake-token"
        currentUser={mockUser}
        initialQuizzes={[sampleQuiz]}
      />
    );

    fireEvent.click(screen.getByText('Dao động cơ học'));
    fireEvent.click(screen.getByText('A'));
    fireEvent.click(screen.getByText(/Submit Quiz/i));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('fake-token', 'quiz-1', { q1: 'A' });
      expect(screen.getByText(/Đúng 1 \/ 1 câu/i)).toBeInTheDocument();
      expect(screen.getByText(/Explanation:/i)).toBeInTheDocument();
    });
  });

  it('supports switching between Public Chat and Private DM in DualChatPanel', () => {
    useClassroomStore.getState().setParticipants([
      {
        socketId: 's-prof',
        userId: 'prof-1',
        fullName: 'Dr. Nguyen',
        role: 'INSTRUCTOR',
        audioEnabled: true,
        videoEnabled: true,
        isScreenSharing: false,
        engagementScore: 0,
        breakoutRoomId: null,
      },
    ]);

    const mockEmit = vi.fn();
    const mockSocket = { emit: mockEmit } as unknown as Parameters<typeof DualChatPanel>[0]['socket'];

    render(<DualChatPanel roomId="cls-1" currentUser={mockUser} socket={mockSocket} />);

    // Send public message
    const input = screen.getByPlaceholderText(/Message class/i);
    fireEvent.change(input, { target: { value: 'Hello $E=mc^2$' } });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(mockEmit).toHaveBeenCalledWith('chat:public', {
      roomId: 'cls-1',
      content: 'Hello $E=mc^2$',
    });

    // Switch to Private DM
    fireEvent.click(screen.getByText(/Private DM/i));
    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'prof-1' } });
    const privInput = screen.getByPlaceholderText(/Send private message/i);
    fireEvent.change(privInput, { target: { value: 'Quick question' } });
    fireEvent.click(screen.getByLabelText('Send message'));
    expect(mockEmit).toHaveBeenCalledWith('chat:private', {
      roomId: 'cls-1',
      targetUserId: 'prof-1',
      content: 'Quick question',
    });
  });

  it('renders InstructorInsights dashboard with timeline, quiz metrics, and at-risk alerts', () => {
    render(
      <InstructorInsights
        classroomId="cls-1"
        token="fake-token"
        initialData={{
          class_id: 'cls-1',
          total_sessions: 51,
          avg_engagement_score: 142.5,
          engagement_timeline: [
            { bucket_start: '2026-12-10 09:00', active_interactions: 120, unique_users: 48 },
          ],
          quiz_item_analysis: [
            {
              quiz_id: 'q1',
              quiz_title: 'Dao động cơ học',
              question_id: 'item-1',
              order_index: 0,
              accuracy_rate: 82.0,
              avg_time_seconds: 24.5,
              difficulty_index: 0.18,
              attempts: 50,
            },
          ],
          at_risk_students: [
            {
              user_id: 'stu-001',
              full_name: 'Student 001',
              avg_active_minutes: 8.0,
              avg_quiz_accuracy: 25.0,
              engagement_score: 18.0,
              risk_reason: 'Low attendance (8.0m) & Low quiz accuracy (25.0%)',
            },
          ],
        }}
      />
    );

    expect(screen.getByText('51')).toBeInTheDocument();
    expect(screen.getByText('142.5')).toBeInTheDocument();
    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(screen.getByText('Student 001')).toBeInTheDocument();
  });
});
