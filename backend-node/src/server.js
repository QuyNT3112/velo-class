const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { RoomStore } = require('./state/roomStore');
const { registerRoomHandler } = require('./sockets/roomHandler');
const { registerCanvasHandler } = require('./sockets/canvasHandler');
const { registerChatHandler } = require('./sockets/chatHandler');
const { registerWebRTCSignaling } = require('./webrtc/signaling');

function createServer(options = {}) {
  const app = express();
  const corsOrigin = options.corsOrigin || process.env.CORS_ORIGIN || 'http://localhost:3000';

  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'veloclass-node' });
  });

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  const store = new RoomStore();

  io.on('connection', (socket) => {
    registerRoomHandler(io, socket, store);
    registerCanvasHandler(io, socket, store);
    registerChatHandler(io, socket, store);
    registerWebRTCSignaling(io, socket, store);
  });

  return { app, httpServer, io, store };
}

module.exports = { createServer };
