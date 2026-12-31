import { pgTable, text, integer, timestamp, jsonb, index } from "drizzle-orm/pg-core";
import type { PredicateRule } from "../../shared/types/astral";
import { tag } from "./tag";

export const predicate = pgTable(
  "predicate",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    icon: text("icon").default("i-lucide-filter").notNull(),
    matchMode: text("match_mode").$type<"all" | "any">().default("all").notNull(),
    rules: jsonb("rules").$type<PredicateRule[]>().default([]).notNull(),
    autoTagId: text("auto_tag_id").references(() => tag.id, { onDelete: "set null" }),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (t) => [index("predicate_userId_idx").on(t.userId)],
);
