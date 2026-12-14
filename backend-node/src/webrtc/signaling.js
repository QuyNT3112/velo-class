const { emitTelemetry } = require('../telemetry/producer');

/**
 * WebRTC mesh signaling and media state synchronization
 * (SDP offers/answers, ICE candidates, audio/video mute, and granular screen sharing).
 */
function registerWebRTCSignaling(io, socket, store) {
  socket.on('webrtc:offer', ({ targetSocketId, offer }) => {
    if (!targetSocketId || !offer) return;
    io.to(targetSocketId).emit('webrtc:offer', {
      fromSocketId: socket.id,
      user: socket.data.user,
      offer,
    });
  });

  socket.on('webrtc:answer', ({ targetSocketId, answer }) => {
    if (!targetSocketId || !answer) return;
    io.to(targetSocketId).emit('webrtc:answer', {
      fromSocketId: socket.id,
      answer,
    });
  });

  socket.on('webrtc:ice-candidate', ({ targetSocketId, candidate }) => {
    if (!targetSocketId || !candidate) return;
    io.to(targetSocketId).emit('webrtc:ice-candidate', {
      fromSocketId: socket.id,
      candidate,
    });
  });

  socket.on('media:toggle', ({ roomId, audioEnabled, videoEnabled }) => {
    if (!roomId) return;
    const room = store.getOrCreateRoom(roomId);
    const p = room.participants.get(socket.id);
    if (p) {
      if (typeof audioEnabled === 'boolean') {
        p.audioEnabled = audioEnabled;
        emitTelemetry('veloclass.classroom.events', {
          eventType: 'mic_toggled',
          classId: roomId,
          userId: p.userId,
          sessionId: socket.id,
          payload: { audioEnabled },
        });
      }
      if (typeof videoEnabled === 'boolean') p.videoEnabled = videoEnabled;
      io.to(roomId).emit('media:participant-updated', {
        socketId: socket.id,
        userId: p.userId,
        audioEnabled: p.audioEnabled,
        videoEnabled: p.videoEnabled,
      });
    }
  });

  socket.on('screen:share-start', ({ roomId, surfaceType, streamId }) => {
    if (!roomId) return;
    const room = store.getOrCreateRoom(roomId);
    const p = room.participants.get(socket.id);
    if (p) {
      p.isScreenSharing = true;
      p.screenStreamId = streamId || null;
      io.to(roomId).emit('screen:share-started', {
        socketId: socket.id,
        userId: p.userId,
        fullName: p.fullName,
        surfaceType: surfaceType || 'monitor',
        streamId: p.screenStreamId,
      });
    }
  });

  socket.on('screen:share-stop', ({ roomId }) => {
    if (!roomId) return;
    const room = store.getOrCreateRoom(roomId);
    const p = room.participants.get(socket.id);
    if (p) {
      p.isScreenSharing = false;
      p.screenStreamId = null;
      io.to(roomId).emit('screen:share-stopped', {
        socketId: socket.id,
        userId: p.userId,
      });
    }
  });
}

module.exports = { registerWebRTCSignaling };
