import { relations } from "drizzle-orm";
import { pgTable, text, integer, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { starTag } from "./star-tag";

export const tag = pgTable(
  "tag",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    color: text("color").default("#38bdf8").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").default(0).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (t) => [
    index("tag_userId_idx").on(t.userId),
    uniqueIndex("tag_userId_slug_idx").on(t.userId, t.slug),
  ],
);

export const tagsRelations = relations(tag, ({ many }) => ({
  starTags: many(starTag),
}));
