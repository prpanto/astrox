import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { tag } from "~~/database/schema";
import type { TagItem } from "~~/shared/types/astral";
import { TAG_COLORS } from "~~/shared/utils/languages";
import { slugify } from "~~/shared/utils/string";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const createTagSchema = z.object({
  name: z.string().trim().min(1, "Tag name is required").max(50),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  description: z.string().trim().max(240).nullable().optional(),
});

export default defineEventHandler(async (event): Promise<TagItem> => {
  const session = await requireAuthSession(event);
  const body = await readValidatedBody(event, (input) => createTagSchema.parse(input));
  const db = useDatabase();

  const baseSlug = slugify(body.name);
  const existing = await db.query.tag.findFirst({
    where: and(eq(tag.userId, session.user.id), eq(tag.slug, baseSlug)),
  });

  if (existing) {
    throw createError({
      statusCode: 409,
      statusMessage: `A tag named "${existing.name}" already exists.`,
    });
  }

  const [maxOrderRow] = await db
    .select({ maxOrder: sql<number>`coalesce(max(${tag.sortOrder}), -1)::int` })
    .from(tag)
    .where(eq(tag.userId, session.user.id));

  const nextSortOrder = (maxOrderRow?.maxOrder ?? -1) + 1;
  const fallbackColor = TAG_COLORS[nextSortOrder % TAG_COLORS.length] ?? "#38bdf8";

  const [created] = await db
    .insert(tag)
    .values({
      id: randomUUID(),
      userId: session.user.id,
      name: body.name,
      slug: baseSlug,
      color: body.color ?? fallbackColor,
      description: body.description ?? null,
      sortOrder: nextSortOrder,
    })
    .returning();

  if (!created) {
    throw createError({
      statusCode: 500,
      statusMessage: "Failed to create tag.",
    });
  }

  await publishUserEvent(session.user.id, "tag:created", {
    tagId: created.id,
    name: created.name,
  });

  return {
    id: created.id,
    name: created.name,
    slug: created.slug,
    color: created.color,
    description: created.description,
    sortOrder: created.sortOrder,
    starCount: 0,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
});
