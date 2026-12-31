import { and, eq } from "drizzle-orm";
import { predicate } from "~~/database/schema";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, "id");

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "Filter ID is required." });
  }

  const db = useDatabase();
  const [deleted] = await db
    .delete(predicate)
    .where(and(eq(predicate.id, id), eq(predicate.userId, session.user.id)))
    .returning({ id: predicate.id });

  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: "Smart filter not found." });
  }

  await publishUserEvent(session.user.id, "predicate:changed", {
    action: "deleted",
    predicateId: id,
  });

  return { deleted: true, id };
});
