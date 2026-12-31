import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { tag } from "~~/database/schema";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const reorderSchema = z.object({
  tagIds: z.array(z.string().min(1)).min(1),
});

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const { tagIds } = await readValidatedBody(event, (input) => reorderSchema.parse(input));
  const db = useDatabase();

  await Promise.all(
    tagIds.map((tagId, index) =>
      db
        .update(tag)
        .set({ sortOrder: index, updatedAt: new Date() })
        .where(and(eq(tag.id, tagId), eq(tag.userId, session.user.id))),
    ),
  );

  await publishUserEvent(session.user.id, "tags:reordered", { count: tagIds.length });

  return { ok: true };
});
