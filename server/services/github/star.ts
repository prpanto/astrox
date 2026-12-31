import { and, desc, eq, isNotNull } from "drizzle-orm";
import { predicate, repository, star, starTag } from "~~/database/schema";
import type {
  GitHubRelease,
  StarredRepo,
  SyncStarsMode,
  SyncStarsResult,
} from "~~/shared/types/astral";
import { evaluatePredicate } from "~~/shared/utils/predicates";
import type StarRepository from "~~/server/repositories/github/star";
import useDatabase from "~~/server/utils/database";
import { publishUserEvent } from "~~/server/utils/realtime";

export default class StarService {
  constructor(private readonly starRepository: StarRepository) {}

  async listUserStars(userId: string): Promise<StarredRepo[]> {
    const db = useDatabase();

    const rows = await db.query.star.findMany({
      where: eq(star.userId, userId),
      orderBy: [desc(star.starredAt)],
      with: {
        repository: true,
        starTags: {
          with: {
            tag: true,
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.repository.id,
      name: row.repository.name,
      fullName: row.repository.fullName,
      description: row.repository.description,
      url: row.repository.url,
      homepage: row.repository.homepage,
      archived: row.repository.archived,
      forks: row.repository.forks,
      stars: row.repository.stars,
      language: row.repository.language,
      branch: row.repository.branch,
      git: row.repository.git,
      topics: row.repository.topics ?? [],
      hasReadme: row.repository.readme !== null,
      license:
        row.repository.licenseName || row.repository.licenseSlug
          ? {
              name: row.repository.licenseName,
              slug: row.repository.licenseSlug,
              url: row.repository.licenseUrl,
            }
          : null,
      owner: {
        id: row.repository.ownerId,
        username: row.repository.ownerUsername,
        avatar: row.repository.ownerAvatar,
        url: row.repository.ownerUrl,
      },
      repositoryCreatedAt: row.repository.repositoryCreatedAt?.toISOString() ?? null,
      repositoryUpdatedAt: row.repository.repositoryUpdatedAt?.toISOString() ?? null,
      repositoryPushedAt: row.repository.repositoryPushedAt?.toISOString() ?? null,
      starredAt: row.starredAt.toISOString(),
      syncedAt: row.repository.syncedAt.toISOString(),
      tags: row.starTags
        .map((st) => ({
          id: st.tag.id,
          name: st.tag.name,
          slug: st.tag.slug,
          color: st.tag.color,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    }));
  }

  async applyPredicateAutoTags(userId: string, predicateId?: string): Promise<number> {
    const db = useDatabase();

    const rulesList = await db
      .select()
      .from(predicate)
      .where(
        predicateId
          ? and(
              eq(predicate.userId, userId),
              eq(predicate.id, predicateId),
              isNotNull(predicate.autoTagId),
            )
          : and(eq(predicate.userId, userId), isNotNull(predicate.autoTagId)),
      );

    if (rulesList.length === 0) return 0;

    const userStars = await this.listUserStars(userId);
    const toInsert: Array<{ userId: string; repoId: string; tagId: string }> = [];

    for (const rule of rulesList) {
      if (!rule.autoTagId) continue;
      for (const item of userStars) {
        if (item.tags.some((t) => t.id === rule.autoTagId)) continue;
        if (evaluatePredicate(item, rule)) {
          toInsert.push({
            userId,
            repoId: item.id,
            tagId: rule.autoTagId,
          });
        }
      }
    }

    if (toInsert.length === 0) return 0;

    const chunkSize = 200;
    for (let i = 0; i < toInsert.length; i += chunkSize) {
      await db
        .insert(starTag)
        .values(toInsert.slice(i, i + chunkSize))
        .onConflictDoNothing();
    }

    return toInsert.length;
  }

  async syncUserStars(
    userId: string,
    accessToken: string,
    requestedMode: SyncStarsMode = "full",
  ): Promise<SyncStarsResult> {
    const db = useDatabase();
    let effectiveMode: SyncStarsMode = requestedMode;
    let stopBeforeStarredAt: Date | null = null;
    let knownRepoIds: Set<string> | undefined;

    if (requestedMode === "quick") {
      const existingRows = await db
        .select({ repoId: star.repoId, starredAt: star.starredAt })
        .from(star)
        .where(eq(star.userId, userId))
        .orderBy(desc(star.starredAt));

      if (existingRows.length === 0) {
        effectiveMode = "full";
      } else {
        stopBeforeStarredAt = existingRows[0]?.starredAt ?? null;
        knownRepoIds = new Set(existingRows.map((r) => r.repoId));
      }
    }

    await publishUserEvent(
      userId,
      "stars:sync-start",
      { page: 0, fetched: 0, mode: effectiveMode },
      { persist: false },
    );

    const repoClient = this.starRepository.token(accessToken);
    const fetchedStars = await repoClient.fetch({
      stopBeforeStarredAt,
      knownRepoIds,
      onPage: async ({ page, fetched }) => {
        await publishUserEvent(
          userId,
          "stars:sync-progress",
          { page, fetched, mode: effectiveMode },
          { persist: false },
        );
      },
    });

    const stored = await repoClient.store(userId, fetchedStars, effectiveMode);
    const autoTagged = await this.applyPredicateAutoTags(userId);

    const result: SyncStarsResult = {
      mode: effectiveMode,
      ...stored,
      autoTagged,
    };

    await publishUserEvent(userId, "stars:synced", { ...result });

    return result;
  }

  async getRepositoryReadme(
    userId: string,
    repoId: string,
    accessTokenOrResolver: string | (() => Promise<string>),
    forceRefresh = false,
  ): Promise<{ readme: string | null; fetchedAt: string | null }> {
    const db = useDatabase();

    const userStar = await db.query.star.findFirst({
      where: and(eq(star.userId, userId), eq(star.repoId, repoId)),
      with: { repository: true },
    });

    if (!userStar) {
      throw createError({
        statusCode: 404,
        statusMessage: "Starred repository not found.",
      });
    }

    const repo = userStar.repository;
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    const isFresh = repo.readmeFetchedAt && repo.readmeFetchedAt.getTime() > oneDayAgo;

    if (!forceRefresh && isFresh) {
      return {
        readme: repo.readme,
        fetchedAt: repo.readmeFetchedAt?.toISOString() ?? null,
      };
    }

    const accessToken =
      typeof accessTokenOrResolver === "function"
        ? await accessTokenOrResolver()
        : accessTokenOrResolver;

    const readme = await this.starRepository
      .token(accessToken)
      .fetchReadme(repo.ownerUsername, repo.name);

    const now = new Date();
    await db
      .update(repository)
      .set({
        readme,
        readmeFetchedAt: now,
      })
      .where(eq(repository.id, repoId));

    return {
      readme,
      fetchedAt: now.toISOString(),
    };
  }

  async getRepositoryReleases(
    userId: string,
    repoId: string,
    accessToken: string,
  ): Promise<GitHubRelease[]> {
    const db = useDatabase();

    const userStar = await db.query.star.findFirst({
      where: and(eq(star.userId, userId), eq(star.repoId, repoId)),
      with: { repository: true },
    });

    if (!userStar) {
      throw createError({
        statusCode: 404,
        statusMessage: "Starred repository not found.",
      });
    }

    return await this.starRepository
      .token(accessToken)
      .fetchReleases(userStar.repository.ownerUsername, userStar.repository.name);
  }
}
