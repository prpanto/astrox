import { and, eq } from "drizzle-orm";
import { star, starTag } from "~~/database/schema";
import app from "#server/utils/app";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireGitHubAccessToken } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const { userId, accessToken } = await requireGitHubAccessToken(event);
  const rawRepoId = getRouterParam(event, "repoId");

  if (!rawRepoId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Repository ID is required.",
    });
  }

  const repoId = decodeURIComponent(rawRepoId);
  const db = useDatabase();

  const existing = await db.query.star.findFirst({
    where: and(eq(star.userId, userId), eq(star.repoId, repoId)),
    with: { repository: true },
  });

  if (!existing) {
    throw createError({
      statusCode: 404,
      statusMessage: "Starred repository not found.",
    });
  }

  await app.starRepository
    .token(accessToken)
    .unstar(existing.repository.ownerUsername, existing.repository.name);

  await db
    .delete(starTag)
    .where(and(eq(starTag.userId, userId), eq(starTag.repoId, repoId)));

  await db
    .delete(star)
    .where(and(eq(star.userId, userId), eq(star.repoId, repoId)));

  await publishUserEvent(userId, "star:removed", { repoId });

  return { removed: true, repoId };
});
