import { findDuplicateRepositoryClusters } from "#server/services/ai";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const { user } = await requireAuthSession(event);
  const query = getQuery(event);
  const rawThreshold = Number(query.threshold ?? 0.8);
  const threshold = Number.isFinite(rawThreshold) ? rawThreshold : 0.8;

  return await findDuplicateRepositoryClusters(user.id, threshold, 25);
});
