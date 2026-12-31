import { relations } from "drizzle-orm";
import { pgTable, text, primaryKey, timestamp, index } from "drizzle-orm/pg-core";
import { repository } from "./repository";
import { star } from "./star";
import { tag } from "./tag";

export const starTag = pgTable(
  "star_tag",
  {
    userId: text("user_id").notNull(),
    repoId: text("repo_id")
      .notNull()
      .references(() => repository.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.repoId, t.tagId] }),
    index("star_tag_userId_tagId_idx").on(t.userId, t.tagId),
    index("star_tag_userId_repoId_idx").on(t.userId, t.repoId),
  ],
);

export const starTagRelations = relations(starTag, ({ one }) => ({
  star: one(star, {
    fields: [starTag.userId, starTag.repoId],
    references: [star.userId, star.repoId],
  }),
  tag: one(tag, {
    fields: [starTag.tagId],
    references: [tag.id],
  }),
}));
