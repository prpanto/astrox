import app from "#server/utils/app";
import { requireGitHubAccessToken } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const { userId } = await requireGitHubAccessToken(event);
  return await app.starService.listUserStars(userId);
});
