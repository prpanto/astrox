import app from "#server/utils/app";
import { requireAuthSession, requireGitHubAccessToken } from "#server/utils/session";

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
  const query = getQuery(event);
  const forceRefresh = query.refresh === "true" || query.refresh === "1";

  return await app.starService.getRepositoryReadme(
    user.id,
    repoId,
    async () => (await requireGitHubAccessToken(event)).accessToken,
    forceRefresh,
  );
});
