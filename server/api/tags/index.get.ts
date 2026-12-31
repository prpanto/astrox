import { asc, eq, sql } from "drizzle-orm";
import { starTag, tag } from "~~/database/schema";
import type { TagItem } from "~~/shared/types/astral";
import useDatabase from "#server/utils/database";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event): Promise<TagItem[]> => {
  const session = await requireAuthSession(event);
  const db = useDatabase();

  const [tags, counts] = await Promise.all([
    db
      .select()
      .from(tag)
      .where(eq(tag.userId, session.user.id))
      .orderBy(asc(tag.sortOrder), asc(tag.name)),
    db
      .select({
        tagId: starTag.tagId,
        count: sql<number>`count(*)::int`,
      })
      .from(starTag)
      .where(eq(starTag.userId, session.user.id))
      .groupBy(starTag.tagId),
  ]);

  const countMap = new Map(counts.map((row) => [row.tagId, row.count]));

  return tags.map((item) => ({
    id: item.id,
    name: item.name,
    slug: item.slug,
    color: item.color,
    description: item.description,
    sortOrder: item.sortOrder,
    starCount: countMap.get(item.id) ?? 0,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));
});
