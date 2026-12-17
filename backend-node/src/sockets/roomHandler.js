const { emitTelemetry } = require('../telemetry/producer');
const { reportAttendanceEvent } = require('../services/attendanceClient');

/**
 * Handles room lifecycle, hand-raise queue, live quick polls,
 * floating sticker reactions, live quiz push, and breakout rooms.
 */
function registerRoomHandler(io, socket, store) {
  socket.on('room:join', ({ roomId, user }) => {
    if (!roomId || !user?.userId) return;

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.user = user;

    const participant = store.addParticipant(roomId, socket.id, user);
    const room = store.getOrCreateRoom(roomId);

    // Report attendance to Python Core API (start session on instructor join, check-in students)
    const userRole = user.role === 'INSTRUCTOR' ? 'INSTRUCTOR' : 'STUDENT';
    reportAttendanceEvent({
      classroomId: roomId,
      userId: user.userId,
      role: userRole,
      action: 'join',
    }).then(() => {
      if (userRole === 'INSTRUCTOR') {
        for (const p of room.participants.values()) {
          if (p.role !== 'INSTRUCTOR' && p.userId !== user.userId) {
            reportAttendanceEvent({
              classroomId: roomId,
              userId: p.userId,
              role: 'STUDENT',
              action: 'join',
            });
          }
        }
      }
    });
    emitTelemetry('veloclass.classroom.events', {
      eventType: 'user_joined_room',
      classId: roomId,
      userId: user.userId,
      sessionId: socket.id,
      payload: { role: user.role || 'STUDENT', fullName: user.fullName },
    });

    // Send current room state to joining user
    socket.emit('room:state', {
      roomId,
      participants: store.getParticipantsList(roomId),
      strokes: room.strokes,
      allowStudentDraw: room.allowStudentDraw,
      handRaiseQueue: room.handRaiseQueue,
      activePoll: room.activePoll
        ? {
            id: room.activePoll.id,
            question: room.activePoll.question,
            options: room.activePoll.options,
            counts: Object.fromEntries(
              room.activePoll.options.map((opt) => [
                opt,
                Array.from(room.activePoll.votes.values()).filter((v) => v === opt).length,
              ])
            ),
          }
        : null,
      activeQuizId: room.activeQuizId,
    });

    socket.to(roomId).emit('room:participant-joined', participant);
  });

  socket.on('room:leave', () => {
    handleDisconnect(io, socket, store);
  });

  // Floating sticker / emoji reactions
  socket.on('reaction:send', ({ roomId, emoji }) => {
    const user = socket.data.user;
    if (!roomId || !user || !emoji) return;
    store.incrementEngagement(roomId, socket.id, 1);
    emitTelemetry('veloclass.classroom.events', {
      eventType: 'sticker_reaction',
      classId: roomId,
      userId: user.userId,
      sessionId: socket.id,
      payload: { emoji, fullName: user.fullName },
    });
    io.to(roomId).emit('reaction:received', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: user.userId,
      fullName: user.fullName,
      emoji,
      timestamp: Date.now(),
    });
  });

  // Hand-raise queue
  socket.on('hand:toggle', ({ roomId, raised }) => {
    const user = socket.data.user;
    if (!roomId || !user) return;
    const room = store.getOrCreateRoom(roomId);

    if (raised) {
      if (!room.handRaiseQueue.some((h) => h.userId === user.userId)) {
        room.handRaiseQueue.push({
          userId: user.userId,
          fullName: user.fullName,
          raisedAt: Date.now(),
        });
        store.incrementEngagement(roomId, socket.id, 2);
        emitTelemetry('veloclass.classroom.events', {
          eventType: 'hand_raised',
          classId: roomId,
          userId: user.userId,
          sessionId: socket.id,
          payload: { fullName: user.fullName },
        });
      }
    } else {
      room.handRaiseQueue = room.handRaiseQueue.filter((h) => h.userId !== user.userId);
    }

    io.to(roomId).emit('hand:queue-updated', room.handRaiseQueue);
  });

  socket.on('hand:clear-user', ({ roomId, targetUserId }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.handRaiseQueue = room.handRaiseQueue.filter((h) => h.userId !== targetUserId);
    io.to(roomId).emit('hand:queue-updated', room.handRaiseQueue);
  });

  // Live Quick Polls
  socket.on('poll:create', ({ roomId, question, options }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);

    const poll = {
      id: `poll-${Date.now()}`,
      question: question || 'Quick Comprehension Check',
      options: Array.isArray(options) && options.length >= 2 ? options : ['Yes', 'No'],
      votes: new Map(),
    };
    room.activePoll = poll;

    io.to(roomId).emit('poll:updated', {
      id: poll.id,
      question: poll.question,
      options: poll.options,
      counts: Object.fromEntries(poll.options.map((o) => [o, 0])),
    });
  });

  socket.on('poll:vote', ({ roomId, option }) => {
    const user = socket.data.user;
    if (!roomId || !user) return;
    const room = store.getOrCreateRoom(roomId);
    if (!room.activePoll || !room.activePoll.options.includes(option)) return;

    room.activePoll.votes.set(user.userId, option);
    store.incrementEngagement(roomId, socket.id, 2);
    emitTelemetry('veloclass.classroom.events', {
      eventType: 'poll_voted',
      classId: roomId,
      userId: user.userId,
      sessionId: socket.id,
      payload: { pollId: room.activePoll.id, option },
    });

    const counts = Object.fromEntries(
      room.activePoll.options.map((opt) => [
        opt,
        Array.from(room.activePoll.votes.values()).filter((v) => v === opt).length,
      ])
    );

    io.to(roomId).emit('poll:updated', {
      id: room.activePoll.id,
      question: room.activePoll.question,
      options: room.activePoll.options,
      counts,
    });
  });

  socket.on('poll:close', ({ roomId }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.activePoll = null;
    io.to(roomId).emit('poll:closed');
  });

  // Live Quiz Push
  socket.on('quiz:push', ({ roomId, quizId, title }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.activeQuizId = quizId;
    io.to(roomId).emit('quiz:pushed', { quizId, title });
  });

  // Breakout Rooms
  socket.on('breakout:create', ({ roomId, groupCount = 2 }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.breakoutRooms.clear();

    const students = Array.from(room.participants.values()).filter((p) => p.role !== 'INSTRUCTOR');
    const count = Math.max(1, Math.min(groupCount, 10));

    for (let i = 1; i <= count; i++) {
      const bId = `${roomId}-breakout-${i}`;
      room.breakoutRooms.set(bId, {
        id: bId,
        name: `Breakout Room ${i}`,
        memberSocketIds: new Set(),
      });
    }

    const bList = Array.from(room.breakoutRooms.values());
    students.forEach((stu, idx) => {
      const target = bList[idx % bList.length];
      target.memberSocketIds.add(stu.socketId);
      stu.breakoutRoomId = target.id;
      io.to(stu.socketId).emit('breakout:assigned', {
        breakoutRoomId: target.id,
        name: target.name,
      });
    });

    io.to(roomId).emit(
      'breakout:updated',
      bList.map((b) => ({
        id: b.id,
        name: b.name,
        memberCount: b.memberSocketIds.size,
      }))
    );
  });

  socket.on('breakout:broadcast', ({ roomId, message }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR' || !message) return;
    io.to(roomId).emit('breakout:announcement', {
      from: user.fullName,
      message,
      timestamp: Date.now(),
    });
  });

  socket.on('breakout:close-all', ({ roomId }) => {
    const user = socket.data.user;
    if (!roomId || user?.role !== 'INSTRUCTOR') return;
    const room = store.getOrCreateRoom(roomId);
    room.breakoutRooms.clear();
    for (const p of room.participants.values()) {
      p.breakoutRoomId = null;
    }
    io.to(roomId).emit('breakout:closed');
  });

  socket.on('disconnect', () => {
    handleDisconnect(io, socket, store);
  });
}

function handleDisconnect(io, socket, store) {
  const roomId = socket.data.roomId;
  if (!roomId) return;

  const removed = store.removeParticipant(roomId, socket.id);
  socket.leave(roomId);
  socket.data.roomId = null;

  if (removed) {
    const currentRoom = store.rooms.get(roomId);
    const stillInRoom =
      currentRoom &&
      Array.from(currentRoom.participants.values()).some((p) => p.userId === removed.userId);
    if (!stillInRoom) {
      reportAttendanceEvent({
        classroomId: roomId,
        userId: removed.userId,
        role: removed.role === 'INSTRUCTOR' ? 'INSTRUCTOR' : 'STUDENT',
        action: 'leave',
      });
    }

    emitTelemetry('veloclass.classroom.events', {
      eventType: 'user_left_room',
      classId: roomId,
      userId: removed.userId,
      sessionId: socket.id,
      payload: { durationMs: Date.now() - removed.joinedAt, engagementScore: removed.engagementScore },
    });
    io.to(roomId).emit('room:participant-left', {
      socketId: socket.id,
      userId: removed.userId,
    });
    const room = store.rooms.get(roomId);
    if (room) {
      io.to(roomId).emit('hand:queue-updated', room.handRaiseQueue);
    }
  }
}

module.exports = { registerRoomHandler };
