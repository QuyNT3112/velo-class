const { io: Client } = require('socket.io-client');
const { createServer } = require('../src/server');

describe('VeloClass Realtime Server', () => {
  let httpServer;
  let io;
  let store;
  let port;

  beforeAll((done) => {
    const srv = createServer({ corsOrigin: '*' });
    httpServer = srv.httpServer;
    io = srv.io;
    store = srv.store;
    httpServer.listen(0, () => {
      port = httpServer.address().port;
      done();
    });
  });

  afterAll((done) => {
    io.close();
    httpServer.close(done);
  });

  function connectClient(user, roomId = 'room-1') {
    return new Promise((resolve) => {
      const client = Client(`http://localhost:${port}`, { transports: ['websocket'] });
      client.on('connect', () => {
        client.once('room:state', (state) => resolve({ client, state }));
        client.emit('room:join', { roomId, user });
      });
    });
  }

  test('routes public chat to all and private 1-on-1 chat strictly to target', async () => {
    const { client: prof } = await connectClient(
      { userId: 'u-prof', fullName: 'Prof. A', role: 'INSTRUCTOR' },
      'chat-room'
    );
    const { client: stu1 } = await connectClient(
      { userId: 'u-stu1', fullName: 'Student 1', role: 'STUDENT' },
      'chat-room'
    );
    const { client: stu2 } = await connectClient(
      { userId: 'u-stu2', fullName: 'Student 2', role: 'STUDENT' },
      'chat-room'
    );

    // Public chat with LaTeX
    const publicPromise = new Promise((resolve) => {
      stu1.once('chat:public', resolve);
    });
    prof.emit('chat:public', { roomId: 'chat-room', content: 'Solve $x^2 + 1 = 0$' });
    const pubMsg = await publicPromise;
    expect(pubMsg.content).toBe('Solve $x^2 + 1 = 0$');
    expect(pubMsg.senderName).toBe('Prof. A');

    // Private chat from stu1 -> prof (stu2 must NOT receive it)
    let stu2ReceivedPrivate = false;
    stu2.on('chat:private', () => {
      stu2ReceivedPrivate = true;
    });

    const privatePromise = new Promise((resolve) => {
      prof.once('chat:private', resolve);
    });
    stu1.emit('chat:private', {
      roomId: 'chat-room',
      targetUserId: 'u-prof',
      content: 'Private question about integral',
    });
    const privMsg = await privatePromise;
    expect(privMsg.mode).toBe('PRIVATE');
    expect(privMsg.senderId).toBe('u-stu1');

    await new Promise((r) => setTimeout(r, 100));
    expect(stu2ReceivedPrivate).toBe(false);

    prof.disconnect();
    stu1.disconnect();
    stu2.disconnect();
  });

  test('enforces canvas drawing permissions and broadcasts strokes', async () => {
    const { client: prof } = await connectClient(
      { userId: 'p1', fullName: 'Prof', role: 'INSTRUCTOR' },
      'canvas-room'
    );
    const { client: stu } = await connectClient(
      { userId: 's1', fullName: 'Student', role: 'STUDENT' },
      'canvas-room'
    );

    // Student locked by default
    const deniedPromise = new Promise((resolve) => {
      stu.once('canvas:permission-denied', resolve);
    });
    stu.emit('canvas:stroke', {
      roomId: 'canvas-room',
      stroke: { tool: 'pen', points: [0, 0, 10, 10], color: '#ff0000' },
    });
    const denied = await deniedPromise;
    expect(denied.message).toContain('locked');

    // Instructor unlocks student drawing
    const permPromise = new Promise((resolve) => {
      stu.once('canvas:permission-updated', resolve);
    });
    prof.emit('canvas:toggle-permission', { roomId: 'canvas-room', allowStudentDraw: true });
    const perm = await permPromise;
    expect(perm.allowStudentDraw).toBe(true);

    // Now student stroke broadcasts to instructor
    const strokePromise = new Promise((resolve) => {
      prof.once('canvas:stroke', resolve);
    });
    stu.emit('canvas:stroke', {
      roomId: 'canvas-room',
      stroke: { tool: 'pen', points: [10, 10, 50, 50], color: '#22c55e' },
    });
    const receivedStroke = await strokePromise;
    expect(receivedStroke.color).toBe('#22c55e');

    prof.disconnect();
    stu.disconnect();
  });

  test('cleans up room state when all participants disconnect', async () => {
    const { client: prof } = await connectClient(
      { userId: 'p-clean', fullName: 'Prof', role: 'INSTRUCTOR' },
      'cleanup-room'
    );
    expect(store.rooms.has('cleanup-room')).toBe(true);

    prof.emit('hand:toggle', { roomId: 'cleanup-room', raised: true });
    await new Promise((r) => setTimeout(r, 50));

    prof.disconnect();
    await new Promise((r) => setTimeout(r, 100));
    expect(store.rooms.has('cleanup-room')).toBe(false);
  });
});
