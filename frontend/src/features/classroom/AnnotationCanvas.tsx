'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  Circle,
  Eraser,
  Highlighter,
  Lock,
  MousePointer2,
  Pen,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  ArrowUpRight,
} from 'lucide-react';
import type { AnnotationTool, CanvasStroke, UserRole } from '@/types';
import { useClassroomStore } from '@/store/useClassroomStore';

interface AnnotationCanvasProps {
  roomId: string;
  userRole: UserRole;
  socket: Socket | null;
}

const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#ffffff'];

function drawStrokeOnCtx(ctx: CanvasRenderingContext2D, stroke: CanvasStroke) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.width;

  if (stroke.tool === 'highlighter') {
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = stroke.width * 3;
  } else if (stroke.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = stroke.width * 4;
  } else if (stroke.tool === 'laser') {
    ctx.shadowColor = stroke.color;
    ctx.shadowBlur = 12;
  }

  const pts = stroke.points;
  if (stroke.tool === 'pen' || stroke.tool === 'highlighter' || stroke.tool === 'eraser' || stroke.tool === 'laser') {
    if (pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) {
        ctx.lineTo(pts[i], pts[i + 1]);
      }
      ctx.stroke();
    }
  } else if (stroke.tool === 'rect' && pts.length >= 4) {
    const [x1, y1, x2, y2] = [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]];
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
  } else if (stroke.tool === 'circle' && pts.length >= 4) {
    const [x1, y1, x2, y2] = [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]];
    const r = Math.hypot(x2 - x1, y2 - y1);
    ctx.beginPath();
    ctx.arc(x1, y1, r, 0, Math.PI * 2);
    ctx.stroke();
  } else if (stroke.tool === 'arrow' && pts.length >= 4) {
    const [x1, y1, x2, y2] = [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]];
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 14;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  } else if (stroke.tool === 'text' && stroke.text && pts.length >= 2) {
    ctx.font = `${Math.max(14, stroke.width * 5)}px sans-serif`;
    ctx.fillText(stroke.text, pts[0], pts[1]);
  }

  ctx.restore();
}

export function AnnotationCanvas({ roomId, userRole, socket }: AnnotationCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { strokes, allowStudentDraw, addStroke, setStrokes } = useClassroomStore();
  const [drawingMode, setDrawingMode] = useState<boolean>(false);
  const [tool, setTool] = useState<AnnotationTool>('pen');
  const [color, setColor] = useState<string>('#ef4444');
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [laserStrokes, setLaserStrokes] = useState<CanvasStroke[]>([]);
  const activeStrokeRef = useRef<CanvasStroke | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const hasPermission = userRole === 'INSTRUCTOR' || allowStudentDraw;
  const canDraw = drawingMode && hasPermission;

  // Redraw canvas whenever persisted strokes or ephemeral laser strokes change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) {
      drawStrokeOnCtx(ctx, s);
    }
    for (const ls of laserStrokes) {
      drawStrokeOnCtx(ctx, ls);
    }
    if (activeStrokeRef.current) {
      drawStrokeOnCtx(ctx, activeStrokeRef.current);
    }
  }, [strokes, laserStrokes, isDrawing]);

  // Fade out laser pointer strokes after 2 seconds
  useEffect(() => {
    if (laserStrokes.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setLaserStrokes((prev) => prev.filter((s) => now - (s.createdAt ?? 0) < 2000));
    }, 250);
    return () => clearInterval(timer);
  }, [laserStrokes.length]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return [(e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    const [x, y] = getCoords(e);

    if (tool === 'text') {
      const text = window.prompt('Enter annotation text:');
      if (!text) return;
      const textStroke: CanvasStroke = {
        id: `${Date.now()}`,
        tool: 'text',
        color,
        width: strokeWidth,
        points: [x, y],
        text,
      };
      addStroke(textStroke);
      socket?.emit('canvas:stroke', { roomId, stroke: textStroke });
      return;
    }

    setIsDrawing(true);
    activeStrokeRef.current = {
      id: `${Date.now()}`,
      tool,
      color,
      width: strokeWidth,
      points: [x, y],
      createdAt: Date.now(),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !activeStrokeRef.current) return;
    const [x, y] = getCoords(e);
    activeStrokeRef.current.points.push(x, y);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const s of strokes) drawStrokeOnCtx(ctx, s);
      for (const ls of laserStrokes) drawStrokeOnCtx(ctx, ls);
      drawStrokeOnCtx(ctx, activeStrokeRef.current);
    }
  };

  const handlePointerUp = () => {
    if (!isDrawing || !activeStrokeRef.current) return;
    setIsDrawing(false);
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;

    if (finished.tool === 'laser') {
      setLaserStrokes((prev) => [...prev, finished]);
    } else {
      addStroke(finished);
    }
    socket?.emit('canvas:stroke', { roomId, stroke: finished });
  };

  const tools: { id: AnnotationTool; label: string; icon: React.ReactNode }[] = [
    { id: 'pen', label: 'Pen', icon: <Pen className="h-4 w-4" /> },
    { id: 'highlighter', label: 'Highlighter', icon: <Highlighter className="h-4 w-4" /> },
    { id: 'laser', label: 'Laser (2s fade)', icon: <MousePointer2 className="h-4 w-4" /> },
    { id: 'rect', label: 'Rectangle', icon: <Square className="h-4 w-4" /> },
    { id: 'circle', label: 'Circle', icon: <Circle className="h-4 w-4" /> },
    { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="h-4 w-4" /> },
    { id: 'text', label: 'Text', icon: <Type className="h-4 w-4" /> },
    { id: 'eraser', label: 'Eraser', icon: <Eraser className="h-4 w-4" /> },
  ];

  return (
    <div className="pointer-events-none absolute inset-0">
      <canvas
        ref={canvasRef}
        width={1280}
        height={720}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`absolute inset-0 h-full w-full ${canDraw ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'}`}
      />

      {/* Pen Mode Toggle Button (positioned below Zoom/Fullscreen controls in top-right) */}
      <button
        type="button"
        onClick={() => setDrawingMode((v) => !v)}
        disabled={!hasPermission}
        title={drawingMode ? 'Tắt chế độ vẽ' : 'Bật bút vẽ lên màn hình'}
        className={`pointer-events-auto absolute right-3 top-14 z-20 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-lg transition ${
          drawingMode
            ? 'bg-indigo-600 text-white ring-2 ring-indigo-300'
            : 'bg-slate-900/85 text-slate-100 hover:bg-slate-800 border border-slate-700'
        } disabled:opacity-40`}
      >
        <Pen className="h-3.5 w-3.5" />
        {drawingMode ? 'Đang vẽ (Tắt)' : 'Bút vẽ'}
      </button>

      {/* Floating Annotation Toolbar (shown when Pen button is toggled ON) */}
      {drawingMode && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex w-max max-w-[95%] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/95 px-3 py-1.5 text-white shadow-xl backdrop-blur">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            title={t.label}
            disabled={!canDraw}
            onClick={() => setTool(t.id)}
            className={`rounded-lg p-1.5 transition ${
              tool === t.id ? 'bg-indigo-600 text-white' : 'hover:bg-slate-700 text-slate-300'
            } disabled:opacity-40`}
          >
            {t.icon}
          </button>
        ))}

        <div className="mx-1 h-5 w-px bg-slate-700" />

        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            disabled={!canDraw}
            onClick={() => setColor(c)}
            className={`h-5 w-5 rounded-full border-2 ${
              color === c ? 'border-white scale-110' : 'border-transparent'
            }`}
            style={{ backgroundColor: c }}
            aria-label={`Color ${c}`}
          />
        ))}

        <input
          type="range"
          min={1}
          max={10}
          value={strokeWidth}
          disabled={!canDraw}
          onChange={(e) => setStrokeWidth(Number(e.target.value))}
          className="ml-1 w-16 accent-indigo-500"
          title="Stroke width"
        />

        <div className="mx-1 h-5 w-px bg-slate-700" />

        <button
          type="button"
          title="Undo"
          disabled={!canDraw}
          onClick={() => socket?.emit('canvas:undo', { roomId })}
          className="rounded-lg p-1.5 hover:bg-slate-700 disabled:opacity-40"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Redo"
          disabled={!canDraw}
          onClick={() => socket?.emit('canvas:redo', { roomId })}
          className="rounded-lg p-1.5 hover:bg-slate-700 disabled:opacity-40"
        >
          <Redo2 className="h-4 w-4" />
        </button>

        {userRole === 'INSTRUCTOR' && (
          <>
            <button
              type="button"
              title="Clear All"
              onClick={() => {
                setStrokes([]);
                setLaserStrokes([]);
                socket?.emit('canvas:clear', { roomId });
              }}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-400 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
            <button
              type="button"
              title={allowStudentDraw ? 'Lock Student Drawing' : 'Unlock Student Drawing'}
              onClick={() =>
                socket?.emit('canvas:toggle-permission', {
                  roomId,
                  allowStudentDraw: !allowStudentDraw,
                })
              }
              className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                allowStudentDraw ? 'bg-emerald-600/80 text-white' : 'bg-slate-700 text-slate-200'
              }`}
            >
              {allowStudentDraw ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {allowStudentDraw ? 'Students Unlocked' : 'Students Locked'}
            </button>
          </>
        )}
        </div>
      )}
    </div>
  );
}
