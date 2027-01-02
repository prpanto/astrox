import { getAiStatus } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  return await getAiStatus(user.id);
});
