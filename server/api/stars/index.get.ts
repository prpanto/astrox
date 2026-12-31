import app from "#server/utils/app";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  return await app.starService.listUserStars(session.user.id);
});
