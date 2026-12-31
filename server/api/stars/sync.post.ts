import { z } from "zod";
import app from "#server/utils/app";
import { requireGitHubAccessToken } from "#server/utils/session";

const syncBodySchema = z
  .object({
    mode: z.enum(["quick", "full"]).default("quick"),
  })
  .optional();

export default defineEventHandler(async (event) => {
  const { userId, accessToken } = await requireGitHubAccessToken(event);
  const rawBody = await readBody(event).catch(() => undefined);
  const parsed = syncBodySchema.parse(rawBody);
  const mode = parsed?.mode ?? "quick";

  return await app.starService.syncUserStars(userId, accessToken, mode);
});
