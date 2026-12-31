import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { star, starTag, tag } from "~~/database/schema";
import app from "#server/utils/app";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession, requireGitHubAccessToken } from "#server/utils/session";

const bulkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_tags"),
    repoIds: z.array(z.string().min(1)).min(1).max(500),
    tagIds: z.array(z.string().min(1)).min(1).max(50),
  }),
  z.object({
    action: z.literal("remove_tags"),
    repoIds: z.array(z.string().min(1)).min(1).max(500),
    tagIds: z.array(z.string().min(1)).min(1).max(50),
  }),
  z.object({
    action: z.literal("unstar"),
    repoIds: z.array(z.string().min(1)).min(1).max(100),
  }),
]);

export default defineEventHandler(async (event) => {
  const payload = await readValidatedBody(event, (input) => bulkSchema.parse(input));
  const db = useDatabase();

  if (payload.action === "unstar") {
    const { userId, accessToken } = await requireGitHubAccessToken(event);

    const targets = await db.query.star.findMany({
      where: and(eq(star.userId, userId), inArray(star.repoId, payload.repoIds)),
      with: { repository: true },
    });

    if (targets.length === 0) {
      return { action: "unstar", affected: 0 };
    }

    const client = app.starRepository.token(accessToken);
    const removedIds: string[] = [];

    for (const item of targets) {
      await client.unstar(item.repository.ownerUsername, item.repository.name);
      removedIds.push(item.repoId);
    }

    if (removedIds.length > 0) {
      await db
        .delete(starTag)
        .where(and(eq(starTag.userId, userId), inArray(starTag.repoId, removedIds)));
      await db
        .delete(star)
        .where(and(eq(star.userId, userId), inArray(star.repoId, removedIds)));
    }

    await publishUserEvent(userId, "star:removed", {
      bulk: true,
      count: removedIds.length,
    });

    return { action: "unstar", affected: removedIds.length };
  }

  const session = await requireAuthSession(event);
  const userId = session.user.id;

  const [ownedStars, ownedTags] = await Promise.all([
    db
      .select({ repoId: star.repoId })
      .from(star)
      .where(and(eq(star.userId, userId), inArray(star.repoId, payload.repoIds))),
    db
      .select({ id: tag.id })
      .from(tag)
      .where(and(eq(tag.userId, userId), inArray(tag.id, payload.tagIds))),
  ]);

  const validRepoIds = ownedStars.map((s) => s.repoId);
  const validTagIds = ownedTags.map((t) => t.id);

  if (validRepoIds.length === 0 || validTagIds.length === 0) {
    return { action: payload.action, affected: 0 };
  }

  if (payload.action === "add_tags") {
    const rows: Array<{ userId: string; repoId: string; tagId: string }> = [];
    for (const repoId of validRepoIds) {
      for (const tagId of validTagIds) {
        rows.push({ userId, repoId, tagId });
      }
    }

    const chunkSize = 250;
    for (let i = 0; i < rows.length; i += chunkSize) {
      await db
        .insert(starTag)
        .values(rows.slice(i, i + chunkSize))
        .onConflictDoNothing();
    }
  } else {
    await db
      .delete(starTag)
      .where(
        and(
          eq(starTag.userId, userId),
          inArray(starTag.repoId, validRepoIds),
          inArray(starTag.tagId, validTagIds),
        ),
      );
  }

  await publishUserEvent(userId, "star:updated", {
    bulk: true,
    action: payload.action,
    count: validRepoIds.length,
  });

  return { action: payload.action, affected: validRepoIds.length };
});
