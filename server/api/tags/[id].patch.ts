import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { tag } from "~~/database/schema";
import { slugify } from "~~/shared/utils/string";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const updateTagSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  description: z.string().trim().max(240).nullable().optional(),
});

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, "id");

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "Tag ID is required." });
  }

  const body = await readValidatedBody(event, (input) => updateTagSchema.parse(input));
  const db = useDatabase();

  const existing = await db.query.tag.findFirst({
    where: and(eq(tag.id, id), eq(tag.userId, session.user.id)),
  });

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: "Tag not found." });
  }

  const nextSlug = body.name ? slugify(body.name) : existing.slug;
  if (body.name && nextSlug !== existing.slug) {
    const conflict = await db.query.tag.findFirst({
      where: and(
        eq(tag.userId, session.user.id),
        eq(tag.slug, nextSlug),
        ne(tag.id, id),
      ),
    });
    if (conflict) {
      throw createError({
        statusCode: 409,
        statusMessage: `A tag named "${conflict.name}" already exists.`,
      });
    }
  }

  const [updated] = await db
    .update(tag)
    .set({
      name: body.name ?? existing.name,
      slug: nextSlug,
      color: body.color ?? existing.color,
      description: body.description !== undefined ? body.description : existing.description,
      updatedAt: new Date(),
    })
    .where(and(eq(tag.id, id), eq(tag.userId, session.user.id)))
    .returning();

  await publishUserEvent(session.user.id, "tag:updated", { tagId: id });

  return updated;
});
