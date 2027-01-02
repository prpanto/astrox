import { getSimilarStarredRepositories } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const rawRepoId = getRouterParam(event, "repoId");

  if (!rawRepoId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Repository ID is required.",
    });
  }

  const repoId = decodeURIComponent(rawRepoId);
  return await getSimilarStarredRepositories(user.id, repoId, 5);
});
