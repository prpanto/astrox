import { pgTable, serial, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import type { RealtimeEventType } from "../../shared/types/astral";

export const realtimeEvent = pgTable(
  "realtime_event",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    type: text("type").$type<RealtimeEventType>().notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("realtime_event_userId_id_idx").on(t.userId, t.id)],
);
