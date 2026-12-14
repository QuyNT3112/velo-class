import { create } from 'zustand';
import type {
  ActivePoll,
  CanvasStroke,
  ChatMessage,
  FloatingReaction,
  HandRaiseItem,
  Participant,
} from '@/types';

interface ClassroomRealtimeState {
  participants: Participant[];
  strokes: CanvasStroke[];
  allowStudentDraw: boolean;
  publicMessages: ChatMessage[];
  privateMessages: ChatMessage[];
  unreadPrivateByUser: Record<string, number>;
  reactions: FloatingReaction[];
  handRaiseQueue: HandRaiseItem[];
  activePoll: ActivePoll | null;
  activeQuizId: string | null;
  breakoutAnnouncement: string | null;
  setParticipants: (participants: Participant[]) => void;
  addParticipant: (p: Participant) => void;
  updateParticipant: (socketId: string, patch: Partial<Participant>) => void;
  removeParticipant: (socketId: string) => void;
  setStrokes: (strokes: CanvasStroke[]) => void;
  addStroke: (stroke: CanvasStroke) => void;
  setAllowStudentDraw: (allowed: boolean) => void;
  addPublicMessage: (msg: ChatMessage) => void;
  addPrivateMessage: (msg: ChatMessage, currentUserId: string) => void;
  clearUnreadForUser: (userId: string) => void;
  addReaction: (r: FloatingReaction) => void;
  removeReaction: (id: string) => void;
  setHandRaiseQueue: (queue: HandRaiseItem[]) => void;
  setActivePoll: (poll: ActivePoll | null) => void;
  setActiveQuizId: (quizId: string | null) => void;
  setBreakoutAnnouncement: (msg: string | null) => void;
  resetRoom: () => void;
}

export const useClassroomStore = create<ClassroomRealtimeState>((set) => ({
  participants: [],
  strokes: [],
  allowStudentDraw: false,
  publicMessages: [],
  privateMessages: [],
  unreadPrivateByUser: {},
  reactions: [],
  handRaiseQueue: [],
  activePoll: null,
  activeQuizId: null,
  breakoutAnnouncement: null,

  setParticipants: (participants) => set({ participants }),
  addParticipant: (p) =>
    set((s) => ({
      participants: s.participants.some((x) => x.socketId === p.socketId)
        ? s.participants
        : [...s.participants, p],
    })),
  updateParticipant: (socketId, patch) =>
    set((s) => ({
      participants: s.participants.map((p) => (p.socketId === socketId ? { ...p, ...patch } : p)),
    })),
  removeParticipant: (socketId) =>
    set((s) => ({
      participants: s.participants.filter((p) => p.socketId !== socketId),
    })),
  setStrokes: (strokes) => set({ strokes }),
  addStroke: (stroke) => set((s) => ({ strokes: [...s.strokes, stroke] })),
  setAllowStudentDraw: (allowStudentDraw) => set({ allowStudentDraw }),
  addPublicMessage: (msg) => set((s) => ({ publicMessages: [...s.publicMessages, msg] })),
  addPrivateMessage: (msg, currentUserId) =>
    set((s) => {
      const peerId = msg.senderId === currentUserId ? msg.targetUserId : msg.senderId;
      const nextUnread = { ...s.unreadPrivateByUser };
      if (msg.senderId !== currentUserId && peerId) {
        nextUnread[peerId] = (nextUnread[peerId] || 0) + 1;
      }
      return {
        privateMessages: [...s.privateMessages, msg],
        unreadPrivateByUser: nextUnread,
      };
    }),
  clearUnreadForUser: (userId) =>
    set((s) => {
      const next = { ...s.unreadPrivateByUser };
      delete next[userId];
      return { unreadPrivateByUser: next };
    }),
  addReaction: (r) => set((s) => ({ reactions: [...s.reactions, r] })),
  removeReaction: (id) => set((s) => ({ reactions: s.reactions.filter((x) => x.id !== id) })),
  setHandRaiseQueue: (handRaiseQueue) => set({ handRaiseQueue }),
  setActivePoll: (activePoll) => set({ activePoll }),
  setActiveQuizId: (activeQuizId) => set({ activeQuizId }),
  setBreakoutAnnouncement: (breakoutAnnouncement) => set({ breakoutAnnouncement }),
  resetRoom: () =>
    set({
      participants: [],
      strokes: [],
      allowStudentDraw: false,
      publicMessages: [],
      privateMessages: [],
      unreadPrivateByUser: {},
      reactions: [],
      handRaiseQueue: [],
      activePoll: null,
      activeQuizId: null,
      breakoutAnnouncement: null,
    }),
}));
