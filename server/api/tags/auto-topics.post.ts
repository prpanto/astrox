import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { star, starTag, tag } from "~~/database/schema";
import { TAG_COLORS } from "~~/shared/utils/languages";
import { slugify } from "~~/shared/utils/string";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z.object({
  topics: z.array(z.string().trim().min(1).max(50)).min(1).max(50),
});

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const userId = session.user.id;
  const { topics } = await readValidatedBody(event, (input) => bodySchema.parse(input));

  const normalizedTopics = [...new Set(topics.map((t) => t.trim().toLowerCase()))];
  const db = useDatabase();

  const [existingTags, userStars, maxOrderRow] = await Promise.all([
    db.select().from(tag).where(eq(tag.userId, userId)),
    db.query.star.findMany({
      where: eq(star.userId, userId),
      with: { repository: true },
    }),
    db
      .select({ maxOrder: sql<number>`coalesce(max(${tag.sortOrder}), -1)::int` })
      .from(tag)
      .where(eq(tag.userId, userId))
      .then((rows) => rows[0]),
  ]);

  const slugToTagId = new Map(existingTags.map((t) => [t.slug, t.id]));
  let nextSortOrder = (maxOrderRow?.maxOrder ?? -1) + 1;
  let tagsCreated = 0;

  const topicToTagId = new Map<string, string>();
  for (const topic of normalizedTopics) {
    const slug = slugify(topic);
    let tagId = slugToTagId.get(slug);
    if (!tagId) {
      tagId = randomUUID();
      const color = TAG_COLORS[nextSortOrder % TAG_COLORS.length] ?? "#38bdf8";
      await db.insert(tag).values({
        id: tagId,
        userId,
        name: topic,
        slug,
        color,
        sortOrder: nextSortOrder,
      });
      slugToTagId.set(slug, tagId);
      nextSortOrder++;
      tagsCreated++;
    }
    topicToTagId.set(topic, tagId);
  }

  const links: Array<{ userId: string; repoId: string; tagId: string }> = [];
  const taggedRepos = new Set<string>();

  for (const item of userStars) {
    const repoTopics = (item.repository.topics ?? []).map((t) => t.toLowerCase());
    for (const topic of repoTopics) {
      const tagId = topicToTagId.get(topic);
      if (tagId) {
        links.push({ userId, repoId: item.repoId, tagId });
        taggedRepos.add(item.repoId);
      }
    }
  }

  const chunkSize = 250;
  for (let i = 0; i < links.length; i += chunkSize) {
    await db
      .insert(starTag)
      .values(links.slice(i, i + chunkSize))
      .onConflictDoNothing();
  }

  await publishUserEvent(userId, "star:updated", {
    source: "auto-topics",
    tagsCreated,
    reposTagged: taggedRepos.size,
  });

  return {
    tagsCreated,
    reposTagged: taggedRepos.size,
    assignmentsCreated: links.length,
  };
});
