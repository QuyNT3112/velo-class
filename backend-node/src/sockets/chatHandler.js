const { emitTelemetry } = require('../telemetry/producer');

/**
 * Handles Dual-Mode Real-time Chat:
 * 1. Public Class Chat (supports text, code snippets, and LaTeX inline math $...$)
 * 2. Private Direct Messaging (1-on-1 routed strictly to sender and target participant)
 */
function registerChatHandler(io, socket, store) {
  socket.on('chat:public', ({ roomId, content }) => {
    const user = socket.data.user;
    if (!roomId || !user || !content?.trim()) return;

    store.incrementEngagement(roomId, socket.id, 1);
    emitTelemetry('veloclass.classroom.events', {
      eventType: 'chat_message',
      classId: roomId,
      userId: user.userId,
      sessionId: socket.id,
      payload: { mode: 'PUBLIC', length: content.trim().length },
    });
    const message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      mode: 'PUBLIC',
      roomId,
      senderId: user.userId,
      senderName: user.fullName,
      senderRole: user.role,
      content: content.trim(),
      timestamp: Date.now(),
    };

    io.to(roomId).emit('chat:public', message);
  });

  socket.on('chat:private', ({ roomId, targetUserId, content }) => {
    const user = socket.data.user;
    if (!roomId || !user || !targetUserId || !content?.trim()) return;

    const targetSocketId = store.findSocketIdByUserId(roomId, targetUserId);
    if (!targetSocketId) {
      socket.emit('chat:error', { message: 'Recipient is not currently in the room' });
      return;
    }

    const message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      mode: 'PRIVATE',
      roomId,
      senderId: user.userId,
      senderName: user.fullName,
      senderRole: user.role,
      targetUserId,
      content: content.trim(),
      timestamp: Date.now(),
    };

    // Deliver strictly to recipient and echo back to sender
    io.to(targetSocketId).emit('chat:private', message);
    if (targetSocketId !== socket.id) {
      socket.emit('chat:private', message);
    }
  });
}

module.exports = { registerChatHandler };
