import { asc, eq } from "drizzle-orm";
import { predicate, star, tag } from "~~/database/schema";
import type { AstralExportPayload } from "~~/shared/types/astral";
import useDatabase from "#server/utils/database";
import { requireAuthSession } from "#server/utils/session";

export default defineEventHandler(async (event): Promise<AstralExportPayload> => {
  const session = await requireAuthSession(event);
  const db = useDatabase();

  const [tags, stars, predicates] = await Promise.all([
    db
      .select()
      .from(tag)
      .where(eq(tag.userId, session.user.id))
      .orderBy(asc(tag.sortOrder), asc(tag.name)),
    db.query.star.findMany({
      where: eq(star.userId, session.user.id),
      with: {
        repository: true,
        starTags: {
          with: { tag: true },
        },
      },
    }),
    db
      .select()
      .from(predicate)
      .where(eq(predicate.userId, session.user.id))
      .orderBy(asc(predicate.sortOrder)),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    tags: tags.map((t) => ({
      name: t.name,
      slug: t.slug,
      color: t.color,
      description: t.description,
      sortOrder: t.sortOrder,
    })),
    stars: stars
      .filter((s) => s.starTags.length > 0)
      .map((s) => ({
        repoId: s.repoId,
        fullName: s.repository.fullName,
        tags: s.starTags.map((st) => st.tag.slug),
      })),
    predicates: predicates.map((p) => ({
      name: p.name,
      description: p.description,
      icon: p.icon,
      matchMode: p.matchMode,
      rules: p.rules ?? [],
      sortOrder: p.sortOrder,
    })),
  };
});
