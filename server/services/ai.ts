import { and, cosineDistance, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { repository, star } from "~~/database/schema";
import type {
  AiIndexResult,
  AiStatus,
  AskStarsMessage,
  AskStarsResponse,
  AskStarsSource,
  SemanticSearchResult,
  SimilarRepoItem,
} from "~~/shared/types/astral";
import {
  AI_CHAT_MODEL_ID,
  AI_EMBEDDING_MODEL_KEY,
  embedDocuments,
  embedSearchQuery,
  generateAiText,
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

export async function askUserStars(
  userId: string,
  question: string,
  history: AskStarsMessage[] = [],
): Promise<AskStarsResponse> {
  if (!isAiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }

  const searchRes = await semanticSearchUserStars(userId, question, 14);
  if (searchRes.indexedRepos === 0) {
    throw createError({
      statusCode: 400,
      statusMessage:
        "No repositories are indexed yet. Index your starred repositories first to ask questions.",
    });
  }

  if (searchRes.results.length === 0) {
    return {
      answer:
        "I couldn't find any strongly matching repositories in your indexed GitHub stars for that query. Try rephrasing or indexing the rest of your stars.",
      sources: [],
    };
  }

  const db = useDatabase();
  const repoIds = searchRes.results.map((r) => r.repoId);
  const scoreById = new Map(searchRes.results.map((r) => [r.repoId, r.score]));

  const rows = await db.query.star.findMany({
    where: and(eq(star.userId, userId), inArray(star.repoId, repoIds)),
    with: {
      repository: true,
      starTags: {
        with: {
          tag: true,
        },
      },
    },
  });

  const rowMap = new Map(rows.map((row) => [row.repoId, row]));
  const ordered = repoIds
    .map((id) => rowMap.get(id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

  const sources: AskStarsSource[] = ordered.map((row) => ({
    repoId: row.repository.id,
    fullName: row.repository.fullName,
    description: row.repository.description,
    language: row.repository.language,
    stars: row.repository.stars,
    url: row.repository.url,
    similarity: scoreById.get(row.repoId) ?? 0,
  }));

  const contextLines = ordered.map((row, idx) => {
    const r = row.repository;
    const tagNames = row.starTags.map((st) => st.tag.name);
    const meta = [
      r.language ? `Lang: ${r.language}` : null,
      `Stars: ${r.stars.toLocaleString()}`,
      r.archived ? "ARCHIVED" : null,
      r.topics.length ? `Topics: ${r.topics.slice(0, 8).join(", ")}` : null,
      tagNames.length ? `User tags: ${tagNames.join(", ")}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    return `[${idx + 1}] ${r.fullName} (${r.url})\n${meta}\nDescription: ${r.description || "No description"}`;
  });

  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n\n");

  const system = [
    "You are Astrox AI, an expert assistant that answers questions EXCLUSIVELY using the user's starred GitHub repositories provided below.",
    "Rules:",
    "- Respond in the same language as the user's question (e.g., Greek if asked in Greek, English if asked in English).",
    "- Recommend, compare, or build tech stacks ONLY from the repositories listed in the provided context. Never invent or mention repositories that are not in the context.",
    "- Link repositories in Markdown using [owner/name](url).",
    "- Mention key signals like star count, primary language, and warn if a repo is ARCHIVED.",
    "- Be concise, structured with clear bullet points, and directly actionable.",
  ].join("\n");

  const prompt = [
    "## Relevant Starred Repositories",
    contextLines.join("\n\n"),
    recentHistory ? `## Previous Conversation\n${recentHistory}` : "",
    `## User Question\n${question.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const answer = await generateAiText({
    system,
    prompt,
    temperature: 0.3,
    maxOutputTokens: 1400,
  });

  return {
    answer,
    sources,
  };
}

export async function getSimilarStarredRepositories(
  userId: string,
  repoId: string,
  limit = 5,
): Promise<SimilarRepoItem[]> {
  const db = useDatabase();

  const [source] = await db
    .select({
      embedding: repository.embedding,
      embeddingModel: repository.embeddingModel,
    })
    .from(repository)
    .where(eq(repository.id, repoId))
    .limit(1);

  if (!source?.embedding || source.embeddingModel !== AI_EMBEDDING_MODEL_KEY) {
    return [];
  }

  const distance = cosineDistance(repository.embedding, source.embedding);

  const rows = await db
    .select({
      repoId: repository.id,
      fullName: repository.fullName,
      name: repository.name,
      description: repository.description,
      language: repository.language,
      stars: repository.stars,
      archived: repository.archived,
      ownerAvatar: repository.ownerAvatar,
      distance,
    })
    .from(star)
    .innerJoin(repository, eq(star.repoId, repository.id))
    .where(
      and(
        eq(star.userId, userId),
        ne(repository.id, repoId),
        isNotNull(repository.embedding),
        eq(repository.embeddingModel, AI_EMBEDDING_MODEL_KEY),
      ),
    )
    .orderBy(distance)
    .limit(limit);

  return rows
    .map((row) => ({
      repoId: row.repoId,
      fullName: row.fullName,
      name: row.name,
      description: row.description,
      language: row.language,
      stars: row.stars,
      archived: row.archived,
      ownerAvatar: row.ownerAvatar,
      similarity: Number(Math.max(0, Math.min(1, 1 - Number(row.distance ?? 1))).toFixed(4)),
    }))
    .filter((item) => item.similarity >= 0.55);
}
