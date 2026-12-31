import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { star, starTag, tag } from "~~/database/schema";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const bodySchema = z.union([
  z.object({
    tagIds: z.array(z.string().min(1)),
  }),
  z.object({
    addTagId: z.string().min(1),
  }),
  z.object({
    removeTagId: z.string().min(1),
  }),
]);

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const rawRepoId = getRouterParam(event, "repoId");

  if (!rawRepoId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Repository ID is required.",
    });
  }

  const repoId = decodeURIComponent(rawRepoId);
  const payload = await readValidatedBody(event, (body) => bodySchema.parse(body));
  const db = useDatabase();

  const existingStar = await db.query.star.findFirst({
    where: and(eq(star.userId, session.user.id), eq(star.repoId, repoId)),
  });

  if (!existingStar) {
    throw createError({
      statusCode: 404,
      statusMessage: "Starred repository not found.",
    });
  }

  if ("addTagId" in payload) {
    const ownedTag = await db.query.tag.findFirst({
      where: and(eq(tag.id, payload.addTagId), eq(tag.userId, session.user.id)),
    });
    if (!ownedTag) {
      throw createError({ statusCode: 404, statusMessage: "Tag not found." });
    }
    await db
      .insert(starTag)
      .values({
        userId: session.user.id,
        repoId,
        tagId: payload.addTagId,
      })
      .onConflictDoNothing();
  } else if ("removeTagId" in payload) {
    await db
      .delete(starTag)
      .where(
        and(
          eq(starTag.userId, session.user.id),
          eq(starTag.repoId, repoId),
          eq(starTag.tagId, payload.removeTagId),
        ),
      );
  } else {
    const uniqueTagIds = [...new Set(payload.tagIds)];
    let validTagIds: string[] = [];

    if (uniqueTagIds.length > 0) {
      const ownedTags = await db
        .select({ id: tag.id })
        .from(tag)
        .where(and(eq(tag.userId, session.user.id), inArray(tag.id, uniqueTagIds)));
      validTagIds = ownedTags.map((t) => t.id);
    }

    await db
      .delete(starTag)
      .where(and(eq(starTag.userId, session.user.id), eq(starTag.repoId, repoId)));

    if (validTagIds.length > 0) {
      await db
        .insert(starTag)
        .values(
          validTagIds.map((tagId) => ({
            userId: session.user.id,
            repoId,
            tagId,
          })),
        )
        .onConflictDoNothing();
    }
  }

  const updatedTags = await db.query.starTag.findMany({
    where: and(eq(starTag.userId, session.user.id), eq(starTag.repoId, repoId)),
    with: { tag: true },
  });

  await publishUserEvent(session.user.id, "star:updated", {
    repoId,
    field: "tags",
  });

  return {
    repoId,
    tags: updatedTags
      .map((row) => ({
        id: row.tag.id,
        name: row.tag.name,
        slug: row.tag.slug,
        color: row.tag.color,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
});
