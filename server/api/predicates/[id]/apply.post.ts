import app from "#server/utils/app";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, "id");

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "Filter ID is required." });
  }

  const applied = await app.starService.applyPredicateAutoTags(session.user.id, id);

  if (applied > 0) {
    await publishUserEvent(session.user.id, "star:updated", {
      source: "predicate-apply",
      predicateId: id,
      applied,
    });
  }

  return { applied };
});
