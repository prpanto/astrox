import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { predicate, star, starTag, tag } from "~~/database/schema";
import { TAG_COLORS } from "~~/shared/utils/languages";
import { slugify } from "~~/shared/utils/string";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";
import { requireAuthSession } from "#server/utils/session";

const importSchema = z.object({
  version: z.number().optional(),
  tags: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(50),
        slug: z.string().optional(),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        description: z.string().nullable().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .default([]),
  stars: z
    .array(
      z.object({
        repoId: z.string().optional(),
        fullName: z.string().optional(),
        tags: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  predicates: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        description: z.string().nullable().optional(),
        icon: z.string().optional(),
        matchMode: z.enum(["all", "any"]).default("all"),
        rules: z.array(
          z.object({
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
          }),
        ),
        sortOrder: z.number().int().optional(),
      }),
    )
    .default([]),
});

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const data = await readValidatedBody(event, (input) => importSchema.parse(input));
  const db = useDatabase();
  const userId = session.user.id;

  // 1. Upsert tags
  const existingTags = await db.select().from(tag).where(eq(tag.userId, userId));
  const slugToTagId = new Map(existingTags.map((t) => [t.slug, t.id]));
  let tagsImported = 0;

  for (const [index, item] of data.tags.entries()) {
    const slug = item.slug ? slugify(item.slug) : slugify(item.name);
    if (!slugToTagId.has(slug)) {
      const id = randomUUID();
      await db.insert(tag).values({
        id,
        userId,
        name: item.name,
        slug,
        color: item.color ?? TAG_COLORS[index % TAG_COLORS.length] ?? "#38bdf8",
        description: item.description ?? null,
        sortOrder: item.sortOrder ?? existingTags.length + index,
      });
      slugToTagId.set(slug, id);
      tagsImported++;
    }
  }

  // 2. Match existing starred repos by repoId or fullName and restore tag links
  const userStars = await db.query.star.findMany({
    where: eq(star.userId, userId),
    with: { repository: true },
  });
  const byRepoId = new Map(userStars.map((s) => [s.repoId, s.repoId]));
  const byFullName = new Map(
    userStars.map((s) => [s.repository.fullName.toLowerCase(), s.repoId]),
  );

  let starsUpdated = 0;
  for (const entry of data.stars) {
    const matchedRepoId =
      (entry.repoId && byRepoId.get(entry.repoId)) ||
      (entry.fullName && byFullName.get(entry.fullName.toLowerCase()));

    if (!matchedRepoId) continue;

    const tagIdsToLink: string[] = [];
    for (const rawTag of entry.tags) {
      const slug = slugify(rawTag);
      const tagId = slugToTagId.get(slug);
      if (tagId) tagIdsToLink.push(tagId);
    }

    if (tagIdsToLink.length > 0) {
      await db
        .insert(starTag)
        .values(tagIdsToLink.map((tagId) => ({ userId, repoId: matchedRepoId, tagId })))
        .onConflictDoNothing();
    }

    starsUpdated++;
  }

  // 3. Import predicates (skip duplicates by name)
  const existingPredicates = await db
    .select()
    .from(predicate)
    .where(eq(predicate.userId, userId));
  const existingNames = new Set(existingPredicates.map((p) => p.name.toLowerCase()));
  let predicatesImported = 0;

  for (const [index, item] of data.predicates.entries()) {
    if (existingNames.has(item.name.toLowerCase())) continue;
    await db.insert(predicate).values({
      id: randomUUID(),
      userId,
      name: item.name,
      description: item.description ?? null,
      icon: item.icon ?? "i-lucide-sparkles",
      matchMode: item.matchMode,
      rules: item.rules,
      sortOrder: item.sortOrder ?? existingPredicates.length + index,
    });
    existingNames.add(item.name.toLowerCase());
    predicatesImported++;
  }

  await publishUserEvent(userId, "data:imported", {
    tagsImported,
    starsUpdated,
    predicatesImported,
  });

  return {
    tagsImported,
    starsUpdated,
    predicatesImported,
  };
});
