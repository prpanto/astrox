import { randomUUID } from "node:crypto";
import { and, cosineDistance, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { repository, star, starTag, tag } from "~~/database/schema";
import type {
  AiIndexResult,
  AiStatus,
  AiTagSuggestion,
  AskStarsMessage,
  AskStarsResponse,
  AskStarsSource,
  DuplicateCluster,
  GeneratedPredicateDraft,
  RepoSummaryResult,
  SemanticSearchResult,
  SimilarRepoItem,
} from "~~/shared/types/astral";
import { TAG_COLORS } from "~~/shared/utils/languages";
import { slugify } from "~~/shared/utils/string";
import {
  AI_CHAT_MODEL_ID,
  AI_EMBEDDING_MODEL_KEY,
  embedDocuments,
  embedSearchQuery,
  generateAiObject,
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

export async function findDuplicateRepositoryClusters(
  userId: string,
  threshold = 0.8,
  limit = 25,
): Promise<{
  clusters: DuplicateCluster[];
  indexedRepos: number;
  totalRepos: number;
}> {
  const status = await getAiStatus(userId);
  if (status.indexedRepos < 2) {
    return {
      clusters: [],
      indexedRepos: status.indexedRepos,
      totalRepos: status.totalRepos,
    };
  }

  const safeThreshold = Math.min(0.95, Math.max(0.65, threshold));
  const db = useDatabase();

  const pairResult = await db.execute(sql`
    WITH user_repos AS (
      SELECT r.id, r.stars, r.embedding
      FROM "star" s
      INNER JOIN "repository" r ON r.id = s.repo_id
      WHERE s.user_id = ${userId}
        AND r.embedding IS NOT NULL
        AND r.embedding_model = ${AI_EMBEDDING_MODEL_KEY}
      ORDER BY r.stars DESC
      LIMIT 1500
    )
    SELECT
      a.id AS id_a,
      b.id AS id_b,
      (1 - (a.embedding <=> b.embedding))::float AS similarity
    FROM user_repos a
    CROSS JOIN LATERAL (
      SELECT r.id, r.embedding
      FROM "repository" r
      INNER JOIN "star" s2 ON s2.repo_id = r.id AND s2.user_id = ${userId}
      WHERE r.id > a.id
        AND r.embedding IS NOT NULL
        AND r.embedding_model = ${AI_EMBEDDING_MODEL_KEY}
      ORDER BY r.embedding <=> a.embedding
      LIMIT 4
    ) b
    WHERE (1 - (a.embedding <=> b.embedding)) >= ${safeThreshold}
    ORDER BY similarity DESC
    LIMIT 240
  `);

  const pairs = (pairResult.rows as Array<{ id_a: string; id_b: string; similarity: number }>)
    .map((p) => ({
      a: String(p.id_a),
      b: String(p.id_b),
      similarity: Number(p.similarity),
    }))
    .filter((p) => p.a && p.b && p.a !== p.b);

  if (pairs.length === 0) {
    return {
      clusters: [],
      indexedRepos: status.indexedRepos,
      totalRepos: status.totalRepos,
    };
  }

  // Union-Find clustering with max cluster size cap so unrelated items don't chain together
  const parent = new Map<string, string>();
  const size = new Map<string, number>();

  function find(x: string): string {
    const p = parent.get(x) ?? x;
    if (p === x) {
      parent.set(x, x);
      return x;
    }
    const root = find(p);
    parent.set(x, root);
    return root;
  }

  for (const pair of pairs) {
    const ra = find(pair.a);
    const rb = find(pair.b);
    if (ra === rb) continue;
    const sa = size.get(ra) ?? 1;
    const sb = size.get(rb) ?? 1;
    if (sa + sb > 6) continue;
    parent.set(rb, ra);
    size.set(ra, sa + sb);
  }

  const groupMembers = new Map<string, Set<string>>();
  const groupSims = new Map<string, number[]>();

  for (const pair of pairs) {
    const root = find(pair.a);
    if (root !== find(pair.b)) continue;
    let members = groupMembers.get(root);
    if (!members) {
      members = new Set();
      groupMembers.set(root, members);
    }
    members.add(pair.a);
    members.add(pair.b);

    let sims = groupSims.get(root);
    if (!sims) {
      sims = [];
      groupSims.set(root, sims);
    }
    sims.push(pair.similarity);
  }

  const allRepoIds = new Set<string>();
  for (const members of groupMembers.values()) {
    if (members.size >= 2) {
      for (const id of members) allRepoIds.add(id);
    }
  }

  if (allRepoIds.size === 0) {
    return {
      clusters: [],
      indexedRepos: status.indexedRepos,
      totalRepos: status.totalRepos,
    };
  }

  const repoRows = await db
    .select({
      id: repository.id,
      fullName: repository.fullName,
      description: repository.description,
      language: repository.language,
      stars: repository.stars,
      archived: repository.archived,
      repositoryPushedAt: repository.repositoryPushedAt,
      ownerAvatar: repository.ownerAvatar,
      url: repository.url,
      topics: repository.topics,
    })
    .from(repository)
    .where(inArray(repository.id, [...allRepoIds]));

  const repoMap = new Map(repoRows.map((r) => [r.id, r]));

  const clusters: DuplicateCluster[] = [];
  for (const [root, members] of groupMembers.entries()) {
    if (members.size < 2) continue;
    const repos = [...members]
      .map((id) => repoMap.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .sort((a, b) => b.stars - a.stars);

    if (repos.length < 2) continue;

    const topicCounts = new Map<string, number>();
    for (const r of repos) {
      for (const topic of r.topics ?? []) {
        topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1);
      }
    }
    const sharedTopics = [...topicCounts.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic]) => topic);

    const sims = groupSims.get(root) ?? [safeThreshold];
    const avgSimilarity = sims.reduce((acc, v) => acc + v, 0) / sims.length;

    clusters.push({
      id: root,
      avgSimilarity: Number(avgSimilarity.toFixed(4)),
      sharedTopics,
      repos: repos.map((r) => ({
        repoId: r.id,
        fullName: r.fullName,
        description: r.description,
        language: r.language,
        stars: r.stars,
        archived: r.archived,
        repositoryPushedAt: r.repositoryPushedAt?.toISOString() ?? null,
        ownerAvatar: r.ownerAvatar,
        url: r.url,
      })),
    });
  }

  clusters.sort(
    (a, b) => b.avgSimilarity - a.avgSimilarity || b.repos.length - a.repos.length,
  );

  return {
    clusters: clusters.slice(0, limit),
    indexedRepos: status.indexedRepos,
    totalRepos: status.totalRepos,
  };
}

const aiTaggingSchema = z.object({
  suggestions: z.array(
    z.object({
      repoId: z.string(),
      existingTagNames: z.array(z.string()).max(4),
      newTagNames: z.array(z.string()).max(2),
      reason: z.string(),
    }),
  ),
});

export async function suggestAiTagsForRepositories(
  userId: string,
  options: { repoIds?: string[]; limit?: number; allowNewTags?: boolean } = {},
): Promise<AiTagSuggestion[]> {
  if (!isAiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }

  const db = useDatabase();
  const limit = Math.min(Math.max(options.limit ?? 15, 1), 25);
  const allowNewTags = options.allowNewTags ?? true;

  const [existingTags, userStars] = await Promise.all([
    db.select().from(tag).where(eq(tag.userId, userId)),
    db.query.star.findMany({
      where: options.repoIds?.length
        ? and(eq(star.userId, userId), inArray(star.repoId, options.repoIds.slice(0, 25)))
        : eq(star.userId, userId),
      with: {
        repository: true,
        starTags: true,
      },
    }),
  ]);

  const targetStars = options.repoIds?.length
    ? userStars.slice(0, limit)
    : userStars.filter((s) => s.starTags.length === 0).slice(0, limit);

  if (targetStars.length === 0) {
    return [];
  }

  const tagByLowerName = new Map(existingTags.map((t) => [t.name.toLowerCase(), t]));
  const tagBySlug = new Map(existingTags.map((t) => [t.slug, t]));

  const existingTagList = existingTags.length
    ? existingTags
        .map((t) => (t.description ? `- ${t.name}: ${t.description}` : `- ${t.name}`))
        .join("\n")
    : "(No existing tags yet)";

  const repoSummaries = targetStars
    .map((s) => {
      const r = s.repository;
      return JSON.stringify({
        repoId: r.id,
        fullName: r.fullName,
        description: r.description ?? "",
        language: r.language ?? "",
        topics: (r.topics ?? []).slice(0, 10),
      });
    })
    .join("\n");

  const system = [
    "You organize a developer's starred GitHub repositories into clean, reusable tags.",
    "Rules:",
    "- Prefer matching the user's EXISTING tags by exact name whenever they fit.",
    allowNewTags
      ? "- If no existing tag fits well, propose 1-2 short, lowercase, reusable new tag names (1-2 words, e.g. 'vue', 'ai-agents', 'cli', 'ui-kit', 'database'). Reuse the same new tag names across similar repos in this batch."
      : "- Do NOT propose any new tags; leave newTagNames empty.",
    "- Assign 1 to 3 total tags per repo. Keep reason concise (max 12 words).",
    "- Return one suggestion entry for each input repoId.",
  ].join("\n");

  const prompt = [
    "## Existing User Tags",
    existingTagList,
    "",
    "## Repositories to Tag (JSON lines)",
    repoSummaries,
  ].join("\n");

  const result = await generateAiObject({
    system,
    prompt,
    schema: aiTaggingSchema,
    temperature: 0.2,
  });

  const repoById = new Map(targetStars.map((s) => [s.repoId, s.repository]));

  return result.suggestions
    .map((item) => {
      const repo = repoById.get(item.repoId);
      if (!repo) return null;

      const matchedTagIds = new Set<string>();
      const newTags = new Set<string>();

      for (const rawName of item.existingTagNames) {
        const cleaned = rawName.trim();
        if (!cleaned) continue;
        const match =
          tagByLowerName.get(cleaned.toLowerCase()) ?? tagBySlug.get(slugify(cleaned));
        if (match) {
          matchedTagIds.add(match.id);
        } else if (allowNewTags) {
          newTags.add(cleaned.toLowerCase());
        }
      }

      if (allowNewTags) {
        for (const rawNew of item.newTagNames) {
          const cleaned = rawNew.trim().toLowerCase();
          if (!cleaned || cleaned.length > 40) continue;
          const match = tagByLowerName.get(cleaned) ?? tagBySlug.get(slugify(cleaned));
          if (match) {
            matchedTagIds.add(match.id);
          } else {
            newTags.add(cleaned);
          }
        }
      }

      if (matchedTagIds.size === 0 && newTags.size === 0) return null;

      return {
        repoId: repo.id,
        fullName: repo.fullName,
        description: repo.description,
        language: repo.language,
        existingTagIds: [...matchedTagIds],
        suggestedNewTags: [...newTags].slice(0, 3),
        reason: item.reason.trim(),
      } satisfies AiTagSuggestion;
    })
    .filter((x): x is AiTagSuggestion => x !== null);
}

export async function applyAiTagSuggestions(
  userId: string,
  assignments: Array<{
    repoId: string;
    existingTagIds: string[];
    newTagNames: string[];
  }>,
): Promise<{ tagsCreated: number; reposTagged: number; assignmentsCreated: number }> {
  const db = useDatabase();

  const [existingTags, userStars, maxOrderRow] = await Promise.all([
    db.select().from(tag).where(eq(tag.userId, userId)),
    db
      .select({ repoId: star.repoId })
      .from(star)
      .where(eq(star.userId, userId)),
    db
      .select({ maxOrder: sql<number>`coalesce(max(${tag.sortOrder}), -1)::int` })
      .from(tag)
      .where(eq(tag.userId, userId))
      .then((rows) => rows[0]),
  ]);

  const validRepoIds = new Set(userStars.map((s) => s.repoId));
  const validTagIds = new Set(existingTags.map((t) => t.id));
  const slugToTagId = new Map(existingTags.map((t) => [t.slug, t.id]));
  let nextSortOrder = (maxOrderRow?.maxOrder ?? -1) + 1;
  let tagsCreated = 0;

  const links: Array<{ userId: string; repoId: string; tagId: string }> = [];
  const taggedRepos = new Set<string>();

  for (const item of assignments) {
    if (!validRepoIds.has(item.repoId)) continue;

    for (const tagId of item.existingTagIds) {
      if (!validTagIds.has(tagId)) continue;
      links.push({ userId, repoId: item.repoId, tagId });
      taggedRepos.add(item.repoId);
    }

    for (const rawName of item.newTagNames) {
      const cleaned = rawName.trim();
      if (!cleaned) continue;
      const slug = slugify(cleaned);
      if (!slug) continue;

      let tagId = slugToTagId.get(slug);
      if (!tagId) {
        tagId = randomUUID();
        const color = TAG_COLORS[nextSortOrder % TAG_COLORS.length] ?? "#38bdf8";
        await db.insert(tag).values({
          id: tagId,
          userId,
          name: cleaned,
          slug,
          color,
          sortOrder: nextSortOrder,
        });
        slugToTagId.set(slug, tagId);
        validTagIds.add(tagId);
        nextSortOrder++;
        tagsCreated++;
      }

      links.push({ userId, repoId: item.repoId, tagId });
      taggedRepos.add(item.repoId);
    }
  }

  for (let i = 0; i < links.length; i += 250) {
    await db
      .insert(starTag)
      .values(links.slice(i, i + 250))
      .onConflictDoNothing();
  }

  await publishUserEvent(userId, "star:updated", {
    source: "ai-auto-tag",
    tagsCreated,
    reposTagged: taggedRepos.size,
  });

  return {
    tagsCreated,
    reposTagged: taggedRepos.size,
    assignmentsCreated: links.length,
  };
}

export async function getCachedRepositorySummary(
  userId: string,
  repoId: string,
): Promise<RepoSummaryResult | null> {
  const db = useDatabase();
  const row = await db.query.star.findFirst({
    where: and(eq(star.userId, userId), eq(star.repoId, repoId)),
    with: { repository: true },
  });

  if (!row || !row.repository.aiSummary) return null;

  return {
    summary: row.repository.aiSummary,
    generatedAt: (row.repository.aiSummaryAt ?? row.repository.updatedAt).toISOString(),
    cached: true,
  };
}

export async function generateRepositorySummary(
  userId: string,
  repoId: string,
  options: {
    forceRefresh?: boolean;
    readmeText?: string | null;
  } = {},
): Promise<RepoSummaryResult> {
  if (!isAiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }

  const db = useDatabase();
  const row = await db.query.star.findFirst({
    where: and(eq(star.userId, userId), eq(star.repoId, repoId)),
    with: { repository: true },
  });

  if (!row) {
    throw createError({
      statusCode: 404,
      statusMessage: "Starred repository not found.",
    });
  }

  const repo = row.repository;
  if (!options.forceRefresh && repo.aiSummary) {
    return {
      summary: repo.aiSummary,
      generatedAt: (repo.aiSummaryAt ?? repo.updatedAt).toISOString(),
      cached: true,
    };
  }

  const readmeExcerpt = (options.readmeText ?? repo.readme ?? "").slice(0, 10_000);

  const system = [
    "You write crisp developer TL;DR summaries of GitHub repositories.",
    "Output exactly 3 concise Markdown bullets:",
    "- **What it does:** one sentence explaining the core purpose.",
    "- **Stack & fit:** key language/ecosystem and best use case.",
    "- **Highlights / caveats:** standout capabilities, tradeoffs, or maintenance warnings (explicitly note if archived).",
    "Keep the entire summary under 90 words. No preamble or closing text.",
  ].join("\n");

  const prompt = [
    `Repository: ${repo.fullName}`,
    `Language: ${repo.language || "Unknown"} | Stars: ${repo.stars.toLocaleString()} | Archived: ${repo.archived ? "Yes" : "No"}`,
    `Description: ${repo.description || "None"}`,
    repo.topics.length ? `Topics: ${repo.topics.join(", ")}` : "",
    readmeExcerpt ? `\nREADME excerpt:\n${readmeExcerpt}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const summary = await generateAiText({
    system,
    prompt,
    temperature: 0.25,
    maxOutputTokens: 350,
  });

  const now = new Date();
  await db
    .update(repository)
    .set({
      aiSummary: summary,
      aiSummaryAt: now,
    })
    .where(eq(repository.id, repo.id));

  return {
    summary,
    generatedAt: now.toISOString(),
    cached: false,
  };
}

export async function summarizeReleaseNotes(input: {
  repoFullName: string;
  tagName: string;
  releaseName: string;
  body: string;
}): Promise<string> {
  if (!isAiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }

  const system = [
    "You summarize GitHub release notes for busy developers.",
    "Output 3 to 5 concise Markdown bullets highlighting:",
    "- Major new features or improvements",
    "- Important bug fixes or performance changes",
    "- **Breaking changes** (call these out explicitly if present; omit if none)",
    "Keep it under 120 words. No intro or outro text.",
  ].join("\n");

  const prompt = [
    `Repository: ${input.repoFullName}`,
    `Release: ${input.releaseName} (${input.tagName})`,
    "",
    input.body.slice(0, 8000),
  ].join("\n");

  return await generateAiText({
    system,
    prompt,
    temperature: 0.2,
    maxOutputTokens: 400,
  });
}

const generatedPredicateSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(240).nullable(),
  icon: z.enum([
    "i-lucide-sparkles",
    "i-lucide-filter",
    "i-lucide-flame",
    "i-lucide-rocket",
    "i-lucide-code-2",
    "i-lucide-bookmark",
    "i-lucide-cpu",
    "i-lucide-shield",
  ]),
  matchMode: z.enum(["all", "any"]),
  rules: z
    .array(
      z.object({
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
    )
    .min(1)
    .max(8),
});

export async function generatePredicateFromNaturalLanguage(
  userId: string,
  userPrompt: string,
): Promise<GeneratedPredicateDraft> {
  if (!isAiConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "AI is not configured. Add GEMINI_API_KEY to your environment variables.",
    });
  }

  const db = useDatabase();
  const [userTags, topLangRows] = await Promise.all([
    db.select({ name: tag.name }).from(tag).where(eq(tag.userId, userId)).limit(40),
    db
      .select({
        language: repository.language,
        count: sql<number>`count(*)::int`,
      })
      .from(star)
      .innerJoin(repository, eq(star.repoId, repository.id))
      .where(and(eq(star.userId, userId), isNotNull(repository.language)))
      .groupBy(repository.language)
      .orderBy(sql`count(*) desc`)
      .limit(20),
  ]);

  const tagNames = userTags.map((t) => t.name);
  const languages = topLangRows
    .map((r) => r.language)
    .filter((l): l is string => Boolean(l));

  const system = [
    "You convert natural-language filter descriptions (in any language, including Greek or English) into structured Smart Filter predicate rules for a GitHub Stars organizer.",
    "Available targets & valid operators:",
    "- stars, forks: numeric values as strings (e.g. '5000'), operators: gt, lt, equals, not_equals",
    "- archived: value MUST be 'true' or 'false', operators: equals, not_equals",
    "- language: exact GitHub language name (e.g. 'TypeScript', 'Python', 'Vue', 'Rust'), operators: equals, not_equals, contains, not_contains, is_empty, is_not_empty",
    "- tag: user tag name or slug, operators: equals, not_equals, contains, not_contains, is_empty (untagged!), is_not_empty",
    "- topic, name, description, license: string values, operators: contains, not_contains, equals, not_equals, is_empty, is_not_empty",
    "For is_empty / is_not_empty, set value to ''.",
    "Keep filter name concise (2-5 words).",
  ].join("\n");

  const prompt = [
    languages.length ? `User's top languages: ${languages.join(", ")}` : "",
    tagNames.length ? `User's existing tags: ${tagNames.join(", ")}` : "",
    `User request: ${userPrompt.trim()}`,
  ]
    .filter(Boolean)
    .join("\n");

  const draft = await generateAiObject({
    system,
    prompt,
    schema: generatedPredicateSchema,
    temperature: 0.15,
  });

  return {
    name: draft.name.trim(),
    description: draft.description?.trim() || null,
    icon: draft.icon,
    matchMode: draft.matchMode,
    rules: draft.rules.map((r) => ({
      id: randomUUID(),
      target: r.target,
      operator: r.operator,
      value: r.operator === "is_empty" || r.operator === "is_not_empty" ? "" : r.value.trim(),
    })),
  };
}
