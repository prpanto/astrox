import { and, eq } from "drizzle-orm";
import { tag } from "~~/database/schema";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, "id");

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "Tag ID is required." });
  }

  const db = useDatabase();
  const [deleted] = await db
    .delete(tag)
    .where(and(eq(tag.id, id), eq(tag.userId, session.user.id)))
    .returning({ id: tag.id });

  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: "Tag not found." });
  }

  await publishUserEvent(session.user.id, "tag:deleted", { tagId: id });

  return { deleted: true, id };
});
