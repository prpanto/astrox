import { and, cosineDistance, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { repository, star } from "~~/database/schema";
import type {
  AiIndexResult,
  AiStatus,
  SemanticSearchResult,
} from "~~/shared/types/astral";
import {
  AI_CHAT_MODEL_ID,
  AI_EMBEDDING_MODEL_KEY,
  embedDocuments,
  embedSearchQuery,
  isAiConfigured,
} from "#server/utils/ai";
import useDatabase from "#server/utils/database";
import { publishUserEvent } from "#server/utils/realtime";

export interface EmbeddableRepository {
  id: string;
  fullName: string;
  name: string;
  description: string | null;
  language: string | null;
  topics: string[];
  licenseName: string | null;
  archived: boolean;
  stars: number;
}

export function buildRepositoryEmbeddingText(repo: EmbeddableRepository): string {
  const parts: string[] = [repo.fullName];

  if (repo.description?.trim()) {
    parts.push(repo.description.trim());
  }
  if (repo.language) {
    parts.push(`Language: ${repo.language}`);
  }
  if (repo.topics.length > 0) {
    parts.push(`Topics: ${repo.topics.slice(0, 15).join(", ")}`);
  }
  if (repo.licenseName) {
    parts.push(`License: ${repo.licenseName}`);
  }
  if (repo.archived) {
    parts.push("Status: archived");
  }

  return parts.join("\n").slice(0, 1500);
}

export async function getAiStatus(userId: string): Promise<AiStatus> {
  const db = useDatabase();

  const [counts] = await db
    .select({
      totalRepos: sql<number>`count(*)::int`,
      indexedRepos: sql<number>`count(*) filter (where ${repository.embedding} is not null and ${repository.embeddingModel} = ${AI_EMBEDDING_MODEL_KEY})::int`,
    })
    .from(star)
    .innerJoin(repository, eq(star.repoId, repository.id))
    .where(eq(star.userId, userId));

  const totalRepos = counts?.totalRepos ?? 0;
  const indexedRepos = counts?.indexedRepos ?? 0;

  return {
    configured: isAiConfigured(),
    provider: "google",
    embeddingModel: AI_EMBEDDING_MODEL_KEY,
    chatModel: AI_CHAT_MODEL_ID,
    totalRepos,
    indexedRepos,
    pendingRepos: Math.max(0, totalRepos - indexedRepos),
  };
}

export async function indexUserRepositories(
  userId: string,
  options: { limit?: number; force?: boolean } = {},
): Promise<AiIndexResult> {
  if (!isAiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }

  const db = useDatabase();
  const maxToProcess = Math.min(Math.max(options.limit ?? 80, 1), 150);
  const batchSize = 40;

  const condition = options.force
    ? eq(star.userId, userId)
    : and(
        eq(star.userId, userId),
        or(
          isNull(repository.embedding),
          isNull(repository.embeddingModel),
          ne(repository.embeddingModel, AI_EMBEDDING_MODEL_KEY),
        ),
      );

  const pendingRows = await db
    .select({
      id: repository.id,
      fullName: repository.fullName,
      name: repository.name,
      description: repository.description,
      language: repository.language,
      topics: repository.topics,
      licenseName: repository.licenseName,
      archived: repository.archived,
      stars: repository.stars,
    })
    .from(star)
    .innerJoin(repository, eq(star.repoId, repository.id))
    .where(condition)
    .limit(maxToProcess);

  let processed = 0;

  for (let offset = 0; offset < pendingRows.length; offset += batchSize) {
    const batch = pendingRows.slice(offset, offset + batchSize);
    const texts = batch.map(buildRepositoryEmbeddingText);
    const vectors = await embedDocuments(texts);
    const now = new Date();

    await Promise.all(
      batch.map(async (repo, idx) => {
        const vec = vectors[idx];
        if (!vec || vec.length === 0) return;

        await db
          .update(repository)
          .set({
            embedding: vec,
            embeddingModel: AI_EMBEDDING_MODEL_KEY,
            embeddedAt: now,
          })
          .where(eq(repository.id, repo.id));
      }),
    );

    processed += batch.length;

    await publishUserEvent(
      userId,
      "ai:index-progress",
      { processed, batchSize: batch.length },
      { persist: false },
    );
  }

  const status = await getAiStatus(userId);

  if (processed > 0) {
    await publishUserEvent(userId, "ai:indexed", {
      processed,
      indexedRepos: status.indexedRepos,
      pendingRepos: status.pendingRepos,
      totalRepos: status.totalRepos,
    });
  }

  return {
    processed,
    indexedRepos: status.indexedRepos,
    pendingRepos: status.pendingRepos,
    totalRepos: status.totalRepos,
  };
}

export async function countIndexedRepositories(userId: string): Promise<number> {
  const db = useDatabase();
  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
    })
    .from(star)
    .innerJoin(repository, eq(star.repoId, repository.id))
    .where(
      and(
        eq(star.userId, userId),
        isNotNull(repository.embedding),
        eq(repository.embeddingModel, AI_EMBEDDING_MODEL_KEY),
      ),
    );
  return row?.count ?? 0;
}

export async function semanticSearchUserStars(
  userId: string,
  query: string,
  limit = 40,
): Promise<{
  results: SemanticSearchResult[];
  indexedRepos: number;
  totalRepos: number;
}> {
  const trimmed = query.trim();
  const status = await getAiStatus(userId);

  if (!trimmed || status.indexedRepos === 0) {
    return {
      results: [],
      indexedRepos: status.indexedRepos,
      totalRepos: status.totalRepos,
    };
  }

  const queryVector = await embedSearchQuery(trimmed);
  const db = useDatabase();
  const distance = cosineDistance(repository.embedding, queryVector);

  const candidates = await db
    .select({
      repoId: repository.id,
      fullName: repository.fullName,
      description: repository.description,
      language: repository.language,
      topics: repository.topics,
      distance,
    })
    .from(star)
    .innerJoin(repository, eq(star.repoId, repository.id))
    .where(
      and(
        eq(star.userId, userId),
        isNotNull(repository.embedding),
        eq(repository.embeddingModel, AI_EMBEDDING_MODEL_KEY),
      ),
    )
    .orderBy(distance)
    .limit(Math.min(limit * 2, 120));

  const queryTerms = trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const scored: SemanticSearchResult[] = candidates
    .map((row) => {
      const distNum = Number(row.distance ?? 1);
      const vectorScore = Math.max(0, Math.min(1, 1 - distNum));
      const haystack = [
        row.fullName,
        row.description ?? "",
        row.language ?? "",
        ...(row.topics ?? []),
      ]
        .join(" ")
        .toLowerCase();

      let matchedTerms = 0;
      for (const term of queryTerms) {
        if (haystack.includes(term)) matchedTerms++;
      }

      const keywordBoost =
        queryTerms.length > 0 ? (matchedTerms / queryTerms.length) * 0.14 : 0;
      const score = Math.min(1, vectorScore + keywordBoost);

      return {
        repoId: row.repoId,
        score: Number(score.toFixed(4)),
        vectorScore: Number(vectorScore.toFixed(4)),
      };
    })
    .filter((item) => item.vectorScore >= 0.42 || item.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return {
    results: scored,
    indexedRepos: status.indexedRepos,
    totalRepos: status.totalRepos,
  };
}
