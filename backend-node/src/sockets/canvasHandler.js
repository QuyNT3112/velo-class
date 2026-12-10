const { emitTelemetry } = require('../telemetry/producer');

/**
 * Handles real-time interactive canvas annotation overlay (Konva/Fabric strokes,
 * laser pointer, undo/redo, clear-all, and instructor permission toggle).
 */
function registerCanvasHandler(io, socket, store) {
  function canDraw(room, user) {
    if (!user) return false;
    return user.role === 'INSTRUCTOR' || room.allowStudentDraw;
  }

  socket.on('canvas:stroke', ({ roomId, stroke }) => {
    const user = socket.data.user;
    if (!roomId || !stroke) return;
    const room = store.getOrCreateRoom(roomId);

    if (!canDraw(room, user)) {
      socket.emit('canvas:permission-denied', { message: 'Drawing is locked by the instructor' });
      return;
    }

    const enrichedStroke = {
      ...stroke,
      id: stroke.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      authorId: user.userId,
    };

    // Laser pointer strokes are ephemeral and not persisted in undo history
    if (stroke.tool !== 'laser') {
      room.strokes.push(enrichedStroke);
      room.undoneStrokes = [];
    }

    store.incrementEngagement(roomId, socket.id, 1);
    emitTelemetry('veloclass.classroom.events', {
      eventType: 'canvas_stroke',
      classId: roomId,
      userId: user.userId,
      sessionId: socket.id,
      payload: { tool: stroke.tool || 'pen' },
    });
    socket.to(roomId).emit('canvas:stroke', enrichedStroke);
  });

  socket.on('canvas:undo', ({ roomId }) => {
    const user = socket.data.user;
    if (!roomId) return;
    const room = store.getOrCreateRoom(roomId);
    if (!canDraw(room, user) || room.strokes.length === 0) return;

    const popped = room.strokes.pop();
    room.undoneStrokes.push(popped);
    io.to(roomId).emit('canvas:sync', { strokes: room.strokes });
  });

  socket.on('canvas:redo', ({ roomId }) => {
    const user = socket.data.user;
    if (!roomId) return;
    const room = store.getOrCreateRoom(roomId);
    if (!canDraw(room, user) || room.undoneStrokes.length === 0) return;

    const restored = room.undoneStrokes.pop();
    room.strokes.push(restored);
    io.to(roomId).emit('canvas:sync', { strokes: room.strokes });
  });

  socket.on('canvas:clear', ({ roomId }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.strokes = [];
    room.undoneStrokes = [];
    io.to(roomId).emit('canvas:cleared');
  });

  socket.on('canvas:toggle-permission', ({ roomId, allowStudentDraw }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.allowStudentDraw = Boolean(allowStudentDraw);
    io.to(roomId).emit('canvas:permission-updated', { allowStudentDraw: room.allowStudentDraw });
  });
}

module.exports = { registerCanvasHandler };
