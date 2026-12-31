import app from "#server/utils/app";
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
  return await app.starService.getRepositoryReleases(userId, repoId, accessToken);
});
