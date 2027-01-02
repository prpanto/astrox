import { z } from "zod";
import app from "#server/utils/app";
import { generateRepositorySummary } from "#server/services/ai";
import { requireAuthSession, requireGitHubAccessToken } from "#server/utils/session";

const bodySchema = z
  .object({
    refresh: z.boolean().optional(),
  })
  .optional();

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
  const rawBody = await readBody(event).catch(() => undefined);
  const parsed = bodySchema.parse(rawBody);
  const forceRefresh = Boolean(parsed?.refresh);

  let readmeText: string | null = null;
  try {
    const readmeRes = await app.starService.getRepositoryReadme(
      user.id,
      repoId,
      async () => (await requireGitHubAccessToken(event)).accessToken,
      false,
    );
    readmeText = readmeRes.readme;
  } catch {
    // Fall back to metadata-only summary if README is unavailable
  }

  return await generateRepositorySummary(user.id, repoId, {
    forceRefresh,
    readmeText,
  });
});
