'use client';

import React, { useEffect, useRef } from 'react';
import { Mic, MicOff, Pin, VideoOff } from 'lucide-react';
import type { Participant } from '@/types';

interface VideoTileProps {
  participant: Participant;
  stream: MediaStream | null;
  isLocal: boolean;
  isPinned: boolean;
  onTogglePin: () => void;
}

export function VideoTile({
  participant,
  stream,
  isLocal,
  isPinned,
  onTogglePin,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideo = Boolean(stream && stream.getVideoTracks().some((t) => t.readyState === 'live'));

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const initials = participant.fullName
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      onClick={onTogglePin}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onTogglePin();
        }
      }}
      className={`group relative aspect-video cursor-pointer overflow-hidden rounded-xl border bg-slate-900 transition ${
        isPinned
          ? 'border-indigo-500 ring-2 ring-indigo-500/40'
          : 'border-slate-700 hover:border-slate-500'
      }`}
      title={isPinned ? 'Bỏ ghim khỏi màn hình chính' : 'Ghim lên màn hình chính'}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`h-full w-full object-cover ${hasVideo ? 'block' : 'hidden'}`}
      />

      {!hasVideo && (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-900 text-slate-300">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600/30 text-sm font-bold text-indigo-300">
            {initials || '?'}
          </div>
          <span className="flex items-center gap-1 text-[10px] text-slate-500">
            <VideoOff className="h-3 w-3" /> Cam tắt
          </span>
        </div>
      )}

      {/* Pin indicator */}
      <div
        className={`absolute right-1.5 top-1.5 rounded-md p-1 text-white transition ${
          isPinned ? 'bg-indigo-600' : 'bg-black/50 opacity-0 group-hover:opacity-100'
        }`}
      >
        <Pin className="h-3 w-3" />
      </div>

      {/* Participant name & status bar */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2 py-1.5 text-[11px] text-white">
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate font-medium">
            {participant.fullName}
            {isLocal ? ' (Bạn)' : ''}
          </span>
          {participant.role === 'INSTRUCTOR' && (
            <span className="shrink-0 rounded bg-indigo-600 px-1 py-0.5 text-[9px] font-semibold">
              GV
            </span>
          )}
        </div>
        {participant.audioEnabled ? (
          <Mic className="h-3 w-3 shrink-0 text-emerald-400" />
        ) : (
          <MicOff className="h-3 w-3 shrink-0 text-rose-400" />
        )}
      </div>
    </div>
  );
}
