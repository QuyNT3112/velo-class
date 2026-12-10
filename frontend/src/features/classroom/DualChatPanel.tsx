'use client';

import React, { useState } from 'react';
import type { Socket } from 'socket.io-client';
import { Lock, Send, Users } from 'lucide-react';
import { MathText } from '@/components/MathText';
import { useClassroomStore } from '@/store/useClassroomStore';
import type { User } from '@/types';

interface DualChatPanelProps {
  roomId: string;
  currentUser: User;
  socket: Socket | null;
}

export function DualChatPanel({ roomId, currentUser, socket }: DualChatPanelProps) {
  const {
    participants,
    publicMessages,
    privateMessages,
    unreadPrivateByUser,
    clearUnreadForUser,
  } = useClassroomStore();

  const [mode, setMode] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [selectedPeerId, setSelectedPeerId] = useState<string>('');
  const [draft, setDraft] = useState('');

  const otherParticipants = participants.filter((p) => p.userId !== currentUser.id);
  const totalUnread = Object.values(unreadPrivateByUser).reduce((a, b) => a + b, 0);

  const visiblePrivateMessages = privateMessages.filter(
    (m) =>
      (m.senderId === currentUser.id && m.targetUserId === selectedPeerId) ||
      (m.senderId === selectedPeerId && m.targetUserId === currentUser.id)
  );

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !socket) return;

    if (mode === 'PUBLIC') {
      socket.emit('chat:public', { roomId, content: draft.trim() });
    } else if (selectedPeerId) {
      socket.emit('chat:private', {
        roomId,
        targetUserId: selectedPeerId,
        content: draft.trim(),
      });
    }
    setDraft('');
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Mode Switcher */}
      <div className="flex border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setMode('PUBLIC')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition ${
            mode === 'PUBLIC'
              ? 'border-b-2 border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <Users className="h-3.5 w-3.5" /> Public Chat
        </button>
        <button
          type="button"
          onClick={() => setMode('PRIVATE')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition ${
            mode === 'PRIVATE'
              ? 'border-b-2 border-indigo-600 text-indigo-600 dark:text-indigo-400'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
          }`}
        >
          <Lock className="h-3.5 w-3.5" /> Private DM
          {totalUnread > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
              {totalUnread}
            </span>
          )}
        </button>
      </div>

      {/* Peer Selector in Private Mode */}
      {mode === 'PRIVATE' && (
        <div className="border-b border-slate-200 p-2 dark:border-slate-800">
          <select
            value={selectedPeerId}
            onChange={(e) => {
              setSelectedPeerId(e.target.value);
              if (e.target.value) clearUnreadForUser(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">Select participant for 1-on-1 DM...</option>
            {otherParticipants.map((p) => {
              const unread = unreadPrivateByUser[p.userId] || 0;
              return (
                <option key={p.userId} value={p.userId}>
                  {p.fullName} ({p.role}){unread > 0 ? ` [${unread} new]` : ''}
                </option>
              );
            })}
          </select>
        </div>
      )}

      {/* Message List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-sm">
        {mode === 'PUBLIC' ? (
          publicMessages.length === 0 ? (
            <p className="text-center text-xs text-slate-400">
              No messages yet. Supports LaTeX inline math like <code>$E=mc^2$</code>.
            </p>
          ) : (
            publicMessages.map((msg) => (
              <div key={msg.id} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/70">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {msg.senderName}{' '}
                    {msg.senderRole === 'INSTRUCTOR' && (
                      <span className="ml-1 rounded bg-indigo-100 px-1 text-[10px] text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                        Instructor
                      </span>
                    )}
                  </span>
                  <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <div className="mt-1 text-slate-800 dark:text-slate-100">
                  <MathText text={msg.content} />
                </div>
              </div>
            ))
          )
        ) : !selectedPeerId ? (
          <p className="text-center text-xs text-slate-400">Choose a participant above to start a private chat.</p>
        ) : (
          visiblePrivateMessages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg p-2 ${
                msg.senderId === currentUser.id
                  ? 'ml-6 bg-indigo-50 dark:bg-indigo-950/60'
                  : 'mr-6 bg-slate-100 dark:bg-slate-800'
              }`}
            >
              <div className="text-[11px] font-semibold text-slate-500">{msg.senderName}</div>
              <div className="mt-0.5 text-slate-800 dark:text-slate-100">
                <MathText text={msg.content} />
              </div>
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-2 dark:border-slate-800">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={mode === 'PUBLIC' ? 'Message class (supports $LaTeX$)...' : 'Send private message...'}
          disabled={mode === 'PRIVATE' && !selectedPeerId}
          className="flex-1 rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700"
        />
        <button
          type="submit"
          disabled={!draft.trim() || (mode === 'PRIVATE' && !selectedPeerId)}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-white hover:bg-indigo-700 disabled:opacity-40"
          aria-label="Send message"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
