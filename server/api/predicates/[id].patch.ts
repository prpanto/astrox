import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { predicate } from "~~/database/schema";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const predicateRuleSchema = z.object({
  id: z.string().min(1),
  target: z.enum([
    "name",
    "description",
    "language",
    "tag",
    "topic",
    "license",
    "stars",
    "forks",
    "archived",
  ]),
  operator: z.enum([
    "contains",
    "not_contains",
    "equals",
    "not_equals",
    "gt",
    "lt",
    "is_empty",
    "is_not_empty",
  ]),
  value: z.string(),
});

const updatePredicateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(240).nullable().optional(),
  icon: z.string().trim().min(1).max(60).optional(),
  matchMode: z.enum(["all", "any"]).optional(),
  rules: z.array(predicateRuleSchema).min(1).optional(),
  autoTagId: z.string().min(1).nullable().optional(),
});

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, "id");

  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "Filter ID is required." });
  }

  const body = await readValidatedBody(event, (input) => updatePredicateSchema.parse(input));
  const db = useDatabase();

  const existing = await db.query.predicate.findFirst({
    where: and(eq(predicate.id, id), eq(predicate.userId, session.user.id)),
  });

  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: "Smart filter not found." });
  }

  const [updated] = await db
    .update(predicate)
    .set({
      name: body.name ?? existing.name,
      description: body.description !== undefined ? body.description : existing.description,
      icon: body.icon ?? existing.icon,
      matchMode: body.matchMode ?? existing.matchMode,
      rules: body.rules ?? existing.rules,
      autoTagId: body.autoTagId !== undefined ? body.autoTagId : existing.autoTagId,
      updatedAt: new Date(),
    })
    .where(and(eq(predicate.id, id), eq(predicate.userId, session.user.id)))
    .returning();

  await publishUserEvent(session.user.id, "predicate:changed", {
    action: "updated",
    predicateId: id,
  });

  return updated;
});
