import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  return await requireAuthSession(event);
});
