import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import { realtimeEvent } from "~~/database/schema";
import type { RealtimeEventMessage, RealtimeEventType } from "~~/shared/types/astral";
import useDatabase from "./database";

type Listener = (event: RealtimeEventMessage) => void;

const userSubscribers = new Map<string, Set<Listener>>();

export function subscribeUserEvents(userId: string, listener: Listener): () => void {
  let set = userSubscribers.get(userId);
  if (!set) {
    set = new Set();
    userSubscribers.set(userId, set);
  }
  set.add(listener);

  return () => {
    const current = userSubscribers.get(userId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      userSubscribers.delete(userId);
    }
  };
}

export async function publishUserEvent(
  userId: string,
  type: RealtimeEventType,
  payload?: Record<string, unknown>,
  options: { persist?: boolean } = {},
): Promise<RealtimeEventMessage> {
  const { persist = true } = options;
  let eventId: number | undefined;
  let timestamp = new Date().toISOString();

  if (persist) {
    try {
      const db = useDatabase();
      const [inserted] = await db
        .insert(realtimeEvent)
        .values({
          userId,
          type,
          payload: payload ?? null,
        })
        .returning({
          id: realtimeEvent.id,
          createdAt: realtimeEvent.createdAt,
        });

      if (inserted) {
        eventId = inserted.id;
        timestamp = inserted.createdAt.toISOString();

        // Notify Postgres listeners (best-effort across NeonDB connections)
        db.execute(
          sql`SELECT pg_notify('astrox_realtime', ${JSON.stringify({ userId, id: inserted.id, type })})`,
        ).catch(() => {});

        // Periodically prune old events per user (keep latest 200)
        if (inserted.id % 25 === 0) {
          db.delete(realtimeEvent)
            .where(and(eq(realtimeEvent.userId, userId), lt(realtimeEvent.id, inserted.id - 200)))
            .catch(() => {});
        }
      }
    } catch {
      // Never fail a primary user mutation if realtime log write fails
    }
  }

  const message: RealtimeEventMessage = {
    id: eventId,
    type,
    payload,
    timestamp,
  };

  const listeners = userSubscribers.get(userId);
  if (listeners) {
    for (const listener of listeners) {
      try {
        listener(message);
      } catch {
        // Ignore broken subscriber streams; they clean up on close
      }
    }
  }

  return message;
}

export async function getLatestUserEventId(userId: string): Promise<number> {
  try {
    const db = useDatabase();
    const [latest] = await db
      .select({ id: realtimeEvent.id })
      .from(realtimeEvent)
      .where(eq(realtimeEvent.userId, userId))
      .orderBy(desc(realtimeEvent.id))
      .limit(1);
    return latest?.id ?? 0;
  } catch {
    return 0;
  }
}

export async function fetchUserEventsSince(
  userId: string,
  afterId: number,
): Promise<RealtimeEventMessage[]> {
  try {
    const db = useDatabase();
    const rows = await db
      .select()
      .from(realtimeEvent)
      .where(and(eq(realtimeEvent.userId, userId), gt(realtimeEvent.id, afterId)))
      .orderBy(asc(realtimeEvent.id))
      .limit(50);

    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      payload: row.payload ?? undefined,
      timestamp: row.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}
