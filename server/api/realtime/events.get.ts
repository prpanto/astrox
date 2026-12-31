import { requireAuthSession } from "#server/utils/session";
import {
  fetchUserEventsSince,
  getLatestUserEventId,
  subscribeUserEvents,
} from "#server/utils/realtime";
import type { RealtimeEventMessage } from "~~/shared/types/astral";

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const userId = session.user.id;

  const query = getQuery(event);
  const headerLastId = getHeader(event, "last-event-id");
  const requestedLastId = Number(query.lastEventId ?? headerLastId ?? 0);

  let lastSentId = Number.isFinite(requestedLastId) && requestedLastId > 0
    ? requestedLastId
    : await getLatestUserEventId(userId);

  const eventStream = createEventStream(event);
  let closed = false;

  const sendMessage = async (msg: RealtimeEventMessage) => {
    if (closed) return;
    if (msg.id && msg.id <= lastSentId) return;
    if (msg.id) {
      lastSentId = msg.id;
    }

    try {
      await eventStream.push({
        id: msg.id ? String(msg.id) : undefined,
        event: msg.type,
        data: JSON.stringify(msg),
      });
    } catch {
      closed = true;
    }
  };

  // Send initial connected handshake
  await eventStream.push({
    event: "connected",
    data: JSON.stringify({
      id: lastSentId,
      type: "connected",
      payload: { cursor: lastSentId },
      timestamp: new Date().toISOString(),
    } satisfies RealtimeEventMessage),
  });

  // Catch up any missed events if client reconnected with a cursor
  if (requestedLastId > 0) {
    const missed = await fetchUserEventsSince(userId, requestedLastId);
    for (const msg of missed) {
      await sendMessage(msg);
    }
  }

  // Subscribe to instant in-process events
  const unsubscribe = subscribeUserEvents(userId, (msg) => {
    void sendMessage(msg);
  });

  // Poll NeonDB for cross-instance mutations every 4s
  const pollTimer = setInterval(async () => {
    if (closed) return;
    const events = await fetchUserEventsSince(userId, lastSentId);
    for (const msg of events) {
      await sendMessage(msg);
    }
  }, 4000);

  // Keep-alive heartbeat every 20s to prevent proxy timeouts
  const heartbeatTimer = setInterval(() => {
    if (closed) return;
    void eventStream.push({
      event: "ping",
      data: JSON.stringify({ timestamp: new Date().toISOString() }),
    });
  }, 20000);

  eventStream.onClosed(() => {
    closed = true;
    unsubscribe();
    clearInterval(pollTimer);
    clearInterval(heartbeatTimer);
  });

  return eventStream.send();
});
