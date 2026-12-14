'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  BarChart2,
  ChevronLeft,
  ChevronRight,
  Hand,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Radio,
  RotateCcw,
  Users2,
  Video,
  VideoOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnnotationCanvas } from './AnnotationCanvas';
import { VideoTile } from './VideoTile';
import { useWebRTC } from './useWebRTC';
import { useClassroomStore } from '@/store/useClassroomStore';
import type { Participant, User } from '@/types';

interface ClassroomStageProps {
  roomId: string;
  currentUser: User;
  socket: Socket | null;
  chatOpen?: boolean;
  onToggleChat?: () => void;
  unreadChatCount?: number;
}

const STICKERS = ['👍', '❤️', '🎉', '❓', '👏', '🔥', '😂', '🤣', '😢', '😭', '😮'];
const GALLERY_PAGE_SIZE = 8;

function HiddenRemoteAudio({ stream }: { stream: MediaStream }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = stream;
    }
  }, [stream]);
  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export function ClassroomStage({
  roomId,
  currentUser,
  socket,
  chatOpen = false,
  onToggleChat,
  unreadChatCount = 0,
}: ClassroomStageProps) {
  const {
    participants,
    reactions,
    handRaiseQueue,
    activePoll,
    breakoutAnnouncement,
  } = useClassroomStore();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);

  const [audioOn, setAudioOn] = useState(true);
  const [videoOn, setVideoOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [shareSurface, setShareSurface] = useState<'monitor' | 'window' | 'browser'>('monitor');
  const [shareSystemAudio, setShareSystemAudio] = useState(true);
  const [handRaised, setHandRaised] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pinnedSocketId, setPinnedSocketId] = useState<string | null>(null);
  const [galleryPage, setGalleryPage] = useState(0);
  const [pollQuestion, setPollQuestion] = useState('Do you understand this derivation?');

  const {
    localCamStream,
    localScreenStream,
    remoteStreams,
    startCamera,
    stopCamera,
    setMicEnabled,
    startScreenShare,
    stopScreenShare,
  } = useWebRTC(roomId, socket, participants);

  // Resolve camera & screen streams per participant
  const mySocketId = socket?.id || '';
  const getCameraStreamFor = (p: Participant): MediaStream | null => {
    if (p.socketId === mySocketId || p.userId === currentUser.id) {
      return localCamStream;
    }
    const list = remoteStreams[p.socketId] || [];
    return list.find((s) => s.id !== p.screenStreamId) || null;
  };

  const remoteSharer = participants.find(
    (p) => p.socketId !== mySocketId && p.isScreenSharing
  );
  const remoteScreenStream = remoteSharer
    ? (remoteStreams[remoteSharer.socketId] || []).find(
        (s) => !remoteSharer.screenStreamId || s.id === remoteSharer.screenStreamId
      ) || null
    : null;

  const pinnedParticipant = pinnedSocketId
    ? participants.find((p) => p.socketId === pinnedSocketId) || null
    : null;
  const pinnedStream = pinnedParticipant ? getCameraStreamFor(pinnedParticipant) : null;

  const mainStageStream = localScreenStream || remoteScreenStream || pinnedStream || null;
  const mainStageIsLocal =
    Boolean(localScreenStream) ||
    Boolean(
      !remoteScreenStream &&
        pinnedParticipant &&
        (pinnedParticipant.socketId === mySocketId || pinnedParticipant.userId === currentUser.id)
    );

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = mainStageStream;
    }
  }, [mainStageStream]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === stageContainerRef.current);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const clampPan = (nextX: number, nextY: number, targetZoom: number) => {
    const container = stageContainerRef.current;
    if (!container || targetZoom <= 1) return { x: 0, y: 0 };
    const maxX = (container.clientWidth * (targetZoom - 1)) / 2;
    const maxY = (container.clientHeight * (targetZoom - 1)) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  };

  const applyZoom = (nextZoom: number) => {
    const clamped = Math.min(3, Math.max(1, Math.round(nextZoom * 100) / 100));
    setZoom(clamped);
    setPan((prev) => clampPan(prev.x, prev.y, clamped));
  };

  const resetZoomPan = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const toggleFullscreen = async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen errors if blocked by browser policy
    }
  };

  const handlePanStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('button, input, select, label')) return;
    panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePanMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStartRef.current || zoom <= 1) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan(clampPan(panStartRef.current.panX + dx, panStartRef.current.panY + dy, zoom));
  };

  const handlePanEnd = () => {
    panStartRef.current = null;
  };

  const getTouchDistance = (touches: React.TouchList) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select, label')) return;
    if (e.touches.length === 2) {
      pinchRef.current = { dist: getTouchDistance(e.touches), zoom };
      panStartRef.current = null;
    } else if (e.touches.length === 1 && zoom > 1) {
      panStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dist = getTouchDistance(e.touches);
      const scale = dist / pinchRef.current.dist;
      applyZoom(pinchRef.current.zoom * scale);
    } else if (e.touches.length === 1 && panStartRef.current && zoom > 1) {
      const dx = e.touches[0].clientX - panStartRef.current.x;
      const dy = e.touches[0].clientY - panStartRef.current.y;
      setPan(clampPan(panStartRef.current.panX + dx, panStartRef.current.panY + dy, zoom));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) pinchRef.current = null;
    if (e.touches.length === 0) panStartRef.current = null;
  };

  const toggleCamera = async () => {
    if (!videoOn) {
      try {
        await startCamera(audioOn);
        setVideoOn(true);
        socket?.emit('media:toggle', { roomId, videoEnabled: true, audioEnabled: audioOn });
      } catch {
        // Camera unavailable in headless/no-cam environments
      }
    } else {
      stopCamera();
      setVideoOn(false);
      socket?.emit('media:toggle', { roomId, videoEnabled: false });
    }
  };

  const toggleMic = () => {
    const next = !audioOn;
    setMicEnabled(next);
    setAudioOn(next);
    socket?.emit('media:toggle', { roomId, audioEnabled: next });
  };

  const toggleScreenShare = async () => {
    if (!screenSharing) {
      try {
        const stream = await startScreenShare(shareSurface, shareSystemAudio, () => {
          setScreenSharing(false);
          socket?.emit('screen:share-stop', { roomId });
        });
        setScreenSharing(true);
        socket?.emit('screen:share-start', {
          roomId,
          surfaceType: shareSurface,
          streamId: stream.id,
        });
      } catch {
        // User cancelled screen picker
      }
    } else {
      stopScreenShare();
      setScreenSharing(false);
      socket?.emit('screen:share-stop', { roomId });
    }
  };

  const toggleRecording = () => {
    const recordTarget = mainStageStream || localCamStream;
    if (!isRecording && recordTarget) {
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(recordTarget);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `veloclass-${roomId}-${Date.now()}.webm`;
        a.click();
      };
      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
    } else if (recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      setIsRecording(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {breakoutAnnouncement && (
        <div className="rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
          Instructor Broadcast: {breakoutAnnouncement}
        </div>
      )}

      {/* Main Stage: Video / Screen Share + Synchronized Canvas Overlay */}
      <div
        ref={stageContainerRef}
        className={`relative overflow-hidden border border-slate-800 bg-slate-950 shadow-xl ${
          isFullscreen
            ? 'flex h-screen w-screen items-center justify-center rounded-none'
            : 'aspect-video w-full rounded-2xl'
        }`}
      >
        <div
          onPointerDown={handlePanStart}
          onPointerMove={handlePanMove}
          onPointerUp={handlePanEnd}
          onPointerCancel={handlePanEnd}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            touchAction: zoom > 1 ? 'none' : 'auto',
          }}
          className={`relative h-full w-full transition-transform duration-75 ${
            isFullscreen ? 'aspect-video max-h-full max-w-full' : ''
          } ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted={mainStageIsLocal}
            className="h-full w-full object-contain"
          />

          {!mainStageStream && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
              <p className="text-sm font-medium">Interactive Whiteboard &amp; Screen Stage</p>
              <p className="mt-1 text-xs text-slate-500">
                Draw directly on the board, share Screen, or pin any camera below
              </p>
            </div>
          )}

          <AnnotationCanvas roomId={roomId} userRole={currentUser.role} socket={socket} />
        </div>

        {/* Hand-Raise Stage Notification Overlay */}
        {handRaiseQueue.length > 0 && (
          <div className="pointer-events-none absolute left-3 top-3 z-20 flex max-w-[65%] items-center gap-2 rounded-lg border border-amber-400/70 bg-amber-500/90 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-lg backdrop-blur">
            <Hand className="h-4 w-4 shrink-0 animate-bounce" />
            <span className="truncate">
              Đang giơ tay ({handRaiseQueue.length}):{' '}
              {handRaiseQueue.map((h) => h.fullName).join(', ')}
            </span>
          </div>
        )}

        {/* Zoom / Pan & Fullscreen Controls */}
        <div className="absolute right-3 top-3 z-20 flex flex-wrap items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/85 px-2 py-1 text-[11px] text-white shadow-lg backdrop-blur">
          {[1, 1.5, 2].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyZoom(preset)}
              className={`rounded px-1.5 py-0.5 font-medium transition ${
                Math.abs(zoom - preset) < 0.05
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
              title={`Zoom ${preset}x`}
            >
              {preset}x
            </button>
          ))}
          <button
            type="button"
            onClick={() => applyZoom(zoom - 0.25)}
            disabled={zoom <= 1}
            className="rounded p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            aria-label="Zoom out"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyZoom(zoom + 0.25)}
            disabled={zoom >= 3}
            className="rounded p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            aria-label="Zoom in"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          {(zoom > 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={resetZoomPan}
              className="rounded p-1 text-slate-300 hover:bg-slate-800"
              aria-label="Reset zoom"
              title="Reset zoom & pan"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          <div className="mx-0.5 h-3.5 w-px bg-slate-700" />
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-slate-200 hover:bg-slate-800"
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            title={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Floating Animated Sticker Reactions */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {reactions.map((r) => (
            <div
              key={r.id}
              style={{ left: `${r.xPercent}%` }}
              className="animate-bounce absolute bottom-16 flex flex-col items-center"
            >
              <span className="text-3xl drop-shadow">{r.emoji}</span>
              <span className="rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                {r.fullName}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleMic}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              audioOn ? 'bg-slate-100 dark:bg-slate-800' : 'bg-rose-600 text-white'
            }`}
          >
            {audioOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
            {audioOn ? 'Mute' : 'Unmuted'}
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              videoOn ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
            }`}
          >
            {videoOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
            Camera
          </button>

          {/* Granular Screen Sharing Selector */}
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 dark:border-slate-700">
            <select
              value={shareSurface}
              onChange={(e) => setShareSurface(e.target.value as 'monitor' | 'window' | 'browser')}
              className="bg-transparent text-xs focus:outline-none"
              aria-label="Screen share surface"
            >
              <option value="monitor">Entire Screen</option>
              <option value="window">App Window</option>
              <option value="browser">Browser Tab</option>
            </select>
            <label className="flex items-center gap-1 text-[11px] text-slate-500">
              <input
                type="checkbox"
                checked={shareSystemAudio}
                onChange={(e) => setShareSystemAudio(e.target.checked)}
              />
              Audio
            </label>
            <button
              type="button"
              onClick={toggleScreenShare}
              className={`ml-1 flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                screenSharing ? 'bg-emerald-600 text-white' : 'bg-indigo-600 text-white'
              }`}
            >
              <MonitorUp className="h-3.5 w-3.5" />
              {screenSharing ? 'Stop Share' : 'Share'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !handRaised;
              setHandRaised(next);
              socket?.emit('hand:toggle', { roomId, raised: next });
            }}
            className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium ${
              handRaised ? 'bg-amber-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
            }`}
          >
            <Hand className="h-4 w-4" />
            {handRaised ? 'Lower Hand' : 'Raise Hand'}
          </button>

          <button
            type="button"
            onClick={toggleRecording}
            className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium ${
              isRecording ? 'bg-rose-600 text-white' : 'bg-slate-100 dark:bg-slate-800'
            }`}
          >
            <Radio className="h-4 w-4" />
            {isRecording ? 'Stop Rec' : 'Record'}
          </button>

          {onToggleChat && (
            <button
              type="button"
              onClick={onToggleChat}
              title={chatOpen ? 'Đóng khung chat' : 'Mở khung chat'}
              className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                chatOpen
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700'
              }`}
            >
              <MessageSquare className="h-4 w-4" />
              Chat
              {unreadChatCount > 0 && !chatOpen && (
                <span className="ml-0.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Sticker Reactions */}
        <div className="flex items-center gap-1">
          {STICKERS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => socket?.emit('reaction:send', { roomId, emoji })}
              className="rounded-lg p-1.5 text-base transition hover:scale-125 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-Camera Paginated Gallery (Scalable for Large Classes) */}
      {(() => {
        const sortedParticipants = [...participants].sort((a, b) => {
          const aScore = (a.role === 'INSTRUCTOR' ? 4 : 0) + (a.videoEnabled ? 2 : 0);
          const bScore = (b.role === 'INSTRUCTOR' ? 4 : 0) + (b.videoEnabled ? 2 : 0);
          return bScore - aScore;
        });
        const totalPages = Math.max(1, Math.ceil(sortedParticipants.length / GALLERY_PAGE_SIZE));
        const safePage = Math.min(galleryPage, totalPages - 1);
        const visibleParticipants = sortedParticipants.slice(
          safePage * GALLERY_PAGE_SIZE,
          (safePage + 1) * GALLERY_PAGE_SIZE
        );
        const visibleIds = new Set(visibleParticipants.map((p) => p.socketId));
        const hiddenAudioStreams = sortedParticipants
          .filter(
            (p) =>
              !visibleIds.has(p.socketId) &&
              p.socketId !== mySocketId &&
              p.userId !== currentUser.id
          )
          .map((p) => getCameraStreamFor(p))
          .filter((s): s is MediaStream => Boolean(s));

        if (sortedParticipants.length === 0) return null;

        return (
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Camera lớp học ({sortedParticipants.filter((p) => p.videoEnabled).length}/
                {sortedParticipants.length} đang bật cam)
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage === 0}
                    onClick={() => setGalleryPage((p) => Math.max(0, p - 1))}
                    className="rounded border border-slate-300 p-1 disabled:opacity-40 dark:border-slate-700"
                    aria-label="Previous camera page"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Trang {safePage + 1}/{totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages - 1}
                    onClick={() => setGalleryPage((p) => Math.min(totalPages - 1, p + 1))}
                    className="rounded border border-slate-300 p-1 disabled:opacity-40 dark:border-slate-700"
                    aria-label="Next camera page"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {visibleParticipants.map((p) => (
                <VideoTile
                  key={p.socketId}
                  participant={p}
                  stream={getCameraStreamFor(p)}
                  isLocal={p.socketId === mySocketId || p.userId === currentUser.id}
                  isPinned={pinnedSocketId === p.socketId}
                  onTogglePin={() =>
                    setPinnedSocketId((prev) => (prev === p.socketId ? null : p.socketId))
                  }
                />
              ))}
            </div>

            {hiddenAudioStreams.map((stream) => (
              <HiddenRemoteAudio key={stream.id} stream={stream} />
            ))}
          </div>
        );
      })()}

      {/* EdTech Additions Row: Hand-Raise Queue, Quick Polls & Breakout Rooms */}
      <div className="grid gap-3 md:grid-cols-3">
        {/* Hand-Raise & Engagement */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between font-semibold">
            <span>Hand-Raise Queue ({handRaiseQueue.length})</span>
            <span className="text-slate-400">{participants.length} online</span>
          </div>
          {handRaiseQueue.length === 0 ? (
            <p className="text-slate-400">No hands raised.</p>
          ) : (
            <ul className="space-y-1">
              {handRaiseQueue.map((h, i) => (
                <li key={h.userId} className="flex items-center justify-between rounded bg-amber-50 px-2 py-1 dark:bg-amber-950/40">
                  <span>
                    #{i + 1} {h.fullName}
                  </span>
                  {currentUser.role === 'INSTRUCTOR' && (
                    <button
                      type="button"
                      onClick={() => socket?.emit('hand:clear-user', { roomId, targetUserId: h.userId })}
                      className="text-rose-500 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Live Quick Poll */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-1.5 font-semibold">
            <BarChart2 className="h-4 w-4 text-indigo-500" /> Live Quick Poll
          </div>
          {activePoll ? (
            <div className="space-y-1.5">
              <p className="font-medium">{activePoll.question}</p>
              <div className="flex flex-wrap gap-1.5">
                {activePoll.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => socket?.emit('poll:vote', { roomId, option: opt })}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                  >
                    {opt} ({activePoll.counts[opt] || 0})
                  </button>
                ))}
              </div>
              {currentUser.role === 'INSTRUCTOR' && (
                <button
                  type="button"
                  onClick={() => socket?.emit('poll:close', { roomId })}
                  className="text-rose-500 hover:underline"
                >
                  Close Poll
                </button>
              )}
            </div>
          ) : currentUser.role === 'INSTRUCTOR' ? (
            <div className="flex gap-1.5">
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                className="flex-1 rounded border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
              />
              <button
                type="button"
                onClick={() =>
                  socket?.emit('poll:create', {
                    roomId,
                    question: pollQuestion,
                    options: ['Yes', 'No', 'Need Review'],
                  })
                }
                className="rounded bg-indigo-600 px-2.5 py-1 text-white"
              >
                Launch
              </button>
            </div>
          ) : (
            <p className="text-slate-400">No active poll.</p>
          )}
        </div>

        {/* Breakout Rooms */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-1.5 font-semibold">
            <Users2 className="h-4 w-4 text-emerald-500" /> Breakout Rooms
          </div>
          {currentUser.role === 'INSTRUCTOR' ? (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => socket?.emit('breakout:create', { roomId, groupCount: 2 })}
                className="rounded bg-emerald-600 px-2.5 py-1 text-white"
              >
                Split 2 Groups
              </button>
              <button
                type="button"
                onClick={() =>
                  socket?.emit('breakout:broadcast', {
                    roomId,
                    message: '2 minutes remaining in group discussion!',
                  })
                }
                className="rounded bg-slate-700 px-2.5 py-1 text-white"
              >
                Broadcast
              </button>
              <button
                type="button"
                onClick={() => socket?.emit('breakout:close-all', { roomId })}
                className="rounded bg-rose-600 px-2.5 py-1 text-white"
              >
                Close All
              </button>
            </div>
          ) : (
            <p className="text-slate-400">Instructor manages breakout room assignments.</p>
          )}
        </div>
      </div>
    </div>
  );
}
