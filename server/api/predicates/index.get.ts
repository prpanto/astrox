import { asc, eq } from "drizzle-orm";
import { predicate } from "~~/database/schema";
import type { PredicateFilter } from "~~/shared/types/astral";
import useDatabase from "#server/utils/database";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event): Promise<PredicateFilter[]> => {
  const session = await requireAuthSession(event);
  const db = useDatabase();

  const rows = await db
    .select()
    .from(predicate)
    .where(eq(predicate.userId, session.user.id))
    .orderBy(asc(predicate.sortOrder), asc(predicate.name));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    icon: row.icon,
    matchMode: row.matchMode,
    rules: row.rules ?? [],
    autoTagId: row.autoTagId ?? null,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
});
