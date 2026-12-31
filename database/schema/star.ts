import { relations } from "drizzle-orm";
import { pgTable, text, timestamp, primaryKey, index } from "drizzle-orm/pg-core";
import { repository } from "./repository";
import { starTag } from "./star-tag";

export const star = pgTable(
  "star",
  {
    userId: text("user_id").notNull(),
    repoId: text("repo_id")
      .notNull()
      .references(() => repository.id, { onDelete: "cascade" }),
    starredAt: timestamp("starred_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.repoId] }),
    index("star_userId_idx").on(t.userId),
  ],
);

export const starsRelations = relations(star, ({ one, many }) => ({
  repository: one(repository, {
    fields: [star.repoId],
    references: [repository.id],
  }),
  starTags: many(starTag),
}));
