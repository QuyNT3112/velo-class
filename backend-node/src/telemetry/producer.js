const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SPOOL_DIR = path.resolve(process.env.LAKE_LOCAL_PATH || path.join(__dirname, '../../../data_lake'), 'spool');

/**
 * Builds a unified EventEnvelope matching the Python Pydantic contract.
 */
function createEventEnvelope({ eventType, classId, userId, sessionId, payload = {} }) {
  return {
    event_id: crypto.randomUUID(),
    event_type: eventType,
    timestamp_utc: new Date().toISOString(),
    class_id: String(classId),
    user_id: String(userId),
    session_id: String(sessionId),
    payload,
  };
}

/**
 * Non-blocking fire-and-forget telemetry emitter.
 * Writes asynchronously to the local spool (and/or Redpanda producer) so WebRTC/Socket.io latency is never impacted.
 */
function emitTelemetry(topic, params) {
  const envelope = createEventEnvelope(params);
  setImmediate(() => {
    try {
      fs.mkdirSync(SPOOL_DIR, { recursive: true });
      const filePath = path.join(SPOOL_DIR, `${topic}.jsonl`);
      fs.appendFile(filePath, JSON.stringify(envelope) + '\n', () => {});
    } catch {
      // Never throw from background telemetry
    }
  });
  return envelope;
}

module.exports = { createEventEnvelope, emitTelemetry };
