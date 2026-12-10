/**
 * In-memory room state store for VeloClass real-time sessions.
 * Tracks participants, engagement scores, canvas strokes, drawing permissions,
 * hand-raise queue, live quick polls, and breakout room assignments.
 */
class RoomStore {
  constructor() {
    /** @type {Map<string, object>} */
    this.rooms = new Map();
  }

  getOrCreateRoom(roomId) {
    if (!this.rooms.has(roomId)) {
      this.rooms.set(roomId, {
        roomId,
        participants: new Map(), // socketId -> participant
        strokes: [],
        undoneStrokes: [],
        allowStudentDraw: false,
        handRaiseQueue: [], // [{ userId, fullName, raisedAt }]
        activePoll: null, // { id, question, options: [], votes: Map<userId, optionKey> }
        breakoutRooms: new Map(), // breakoutId -> { id, name, memberSocketIds: Set }
        activeQuizId: null,
      });
    }
    return this.rooms.get(roomId);
  }

  addParticipant(roomId, socketId, user) {
    const room = this.getOrCreateRoom(roomId);
    const participant = {
      socketId,
      userId: user.userId,
      fullName: user.fullName,
      role: user.role || 'STUDENT',
      audioEnabled: true,
      videoEnabled: true,
      isScreenSharing: false,
      joinedAt: Date.now(),
      engagementScore: 0,
      breakoutRoomId: null,
    };
    room.participants.set(socketId, participant);
    return participant;
  }

  removeParticipant(roomId, socketId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;

    const removed = room.participants.get(socketId);
    room.participants.delete(socketId);

    if (removed) {
      room.handRaiseQueue = room.handRaiseQueue.filter((h) => h.userId !== removed.userId);
      for (const bRoom of room.breakoutRooms.values()) {
        bRoom.memberSocketIds.delete(socketId);
      }
    }

    if (room.participants.size === 0) {
      this.rooms.delete(roomId);
    }
    return removed;
  }

  getParticipantsList(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return [];
    return Array.from(room.participants.values());
  }

  incrementEngagement(roomId, socketId, points = 1) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const p = room.participants.get(socketId);
    if (p) {
      p.engagementScore += points;
    }
  }

  findSocketIdByUserId(roomId, userId) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    for (const [sid, p] of room.participants.entries()) {
      if (p.userId === userId) return sid;
    }
    return null;
  }
}

module.exports = { RoomStore };
