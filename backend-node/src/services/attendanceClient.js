const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000/api/v1';
const INTERNAL_SECRET =
  process.env.JWT_SECRET_KEY || 'super-secret-veloclass-jwt-key-change-in-prod';

/**
 * Notify Python Core API about classroom join/leave events for attendance tracking.
 * Runs asynchronously and swallows network errors so realtime Socket.io is never blocked.
 */
async function reportAttendanceEvent({ classroomId, userId, role, action }) {
  if (!classroomId || !userId || !role || !action) return;
  if (typeof fetch !== 'function') return;

  try {
    await fetch(`${PYTHON_API_URL}/attendance/internal/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Secret': INTERNAL_SECRET,
      },
      body: JSON.stringify({
        classroom_id: String(classroomId),
        user_id: String(userId),
        role: role === 'INSTRUCTOR' ? 'INSTRUCTOR' : 'STUDENT',
        action,
      }),
    });
  } catch {
    // Ignore when Python API is unreachable (e.g. isolated Node unit tests)
  }
}

module.exports = { reportAttendanceEvent };
