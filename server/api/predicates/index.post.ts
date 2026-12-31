import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { predicate } from "~~/database/schema";
import type { PredicateFilter } from "~~/shared/types/astral";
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

const createPredicateSchema = z.object({
  name: z.string().trim().min(1, "Filter name is required").max(60),
  description: z.string().trim().max(240).nullable().optional(),
  icon: z.string().trim().min(1).max(60).optional(),
  matchMode: z.enum(["all", "any"]).default("all"),
  rules: z.array(predicateRuleSchema).min(1, "At least one rule is required"),
  autoTagId: z.string().min(1).nullable().optional(),
});

export default defineEventHandler(async (event): Promise<PredicateFilter> => {
  const session = await requireAuthSession(event);
  const body = await readValidatedBody(event, (input) => createPredicateSchema.parse(input));
  const db = useDatabase();

  const [maxOrderRow] = await db
    .select({ maxOrder: sql<number>`coalesce(max(${predicate.sortOrder}), -1)::int` })
    .from(predicate)
    .where(eq(predicate.userId, session.user.id));

  const [created] = await db
    .insert(predicate)
    .values({
      id: randomUUID(),
      userId: session.user.id,
      name: body.name,
      description: body.description ?? null,
      icon: body.icon ?? "i-lucide-sparkles",
      matchMode: body.matchMode,
      rules: body.rules,
      autoTagId: body.autoTagId ?? null,
      sortOrder: (maxOrderRow?.maxOrder ?? -1) + 1,
    })
    .returning();

  if (!created) {
    throw createError({ statusCode: 500, statusMessage: "Failed to create smart filter." });
  }

  await publishUserEvent(session.user.id, "predicate:changed", {
    action: "created",
    predicateId: created.id,
  });

  return {
    id: created.id,
    name: created.name,
    description: created.description,
    icon: created.icon,
    matchMode: created.matchMode,
    rules: created.rules,
    autoTagId: created.autoTagId ?? null,
    sortOrder: created.sortOrder,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
});
