import { Octokit } from "@octokit/core";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { repository, star } from "~~/database/schema";
import type { Repository } from "~~/shared/types/github";
import type { GitHubRelease, SyncStarsMode } from "~~/shared/types/astral";
import useDatabase from "~~/server/utils/database";

interface GitHubStarredWithTimestampItem {
  starred_at: string;
  repo: {
    node_id: string;
    name: string;
    full_name: string;
    description: string | null;
    html_url: string;
    homepage: string | null;
    archived: boolean;
    forks_count: number;
    stargazers_count: number;
    language: string | null;
    default_branch?: string | null;
    git_url: string;
    topics?: string[];
    license?: {
      name: string | null;
      spdx_id: string | null;
      url: string | null;
    } | null;
    created_at?: string | null;
    updated_at?: string | null;
    pushed_at?: string | null;
    owner: {
      id: number | bigint;
      login: string;
      avatar_url: string;
      html_url: string;
    };
  };
}

export interface FetchStarsOptions {
  stopBeforeStarredAt?: Date | null;
  knownRepoIds?: Set<string>;
  onPage?: (info: { page: number; fetched: number }) => void | Promise<void>;
}

export default class StarRepository {
  private octokit: Octokit | null = null;

  token(token: string) {
    this.octokit = new Octokit({
      auth: token,
    });

    return this;
  }

  private ensureOctokit(): Octokit {
    if (!this.octokit) {
      throw new Error("Octokit is not initialized. Set token first.");
    }
    return this.octokit;
  }

  async fetch(options: FetchStarsOptions = {}): Promise<Repository[]> {
    const octokit = this.ensureOctokit();

    const repositories: Repository[] = [];
    let page = 1;
    let hasNextPage = true;
    const stopTimestamp = options.stopBeforeStarredAt?.getTime() ?? null;

    while (hasNextPage) {
      try {
        const response = await octokit.request("GET /user/starred", {
          per_page: 100,
          page,
          sort: "created",
          direction: "desc",
          headers: {
            accept: "application/vnd.github.star+json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
        });

        const rawItems = response.data as unknown as GitHubStarredWithTimestampItem[];

        if (!Array.isArray(rawItems) || rawItems.length === 0) {
          hasNextPage = false;
          break;
        }

        let hitKnownBoundary = false;

        const repos: Repository[] = [];
        for (const entry of rawItems) {
          const repo =
            "repo" in entry
              ? entry.repo
              : (entry as unknown as GitHubStarredWithTimestampItem["repo"]);
          const starredAt = "starred_at" in entry ? entry.starred_at : null;

          if (
            stopTimestamp !== null &&
            starredAt &&
            options.knownRepoIds?.has(repo.node_id) &&
            new Date(starredAt).getTime() <= stopTimestamp
          ) {
            hitKnownBoundary = true;
            break;
          }

          repos.push({
            id: repo.node_id,
            name: repo.name,
            fullname: repo.full_name,
            description: repo.description,
            url: repo.html_url,
            homepage: repo.homepage,
            archived: Boolean(repo.archived),
            forks: repo.forks_count ?? 0,
            stars: repo.stargazers_count ?? 0,
            language: repo.language,
            branch: repo.default_branch,
            git: repo.git_url,
            topics: Array.isArray(repo.topics) ? repo.topics : [],
            license: repo.license
              ? {
                  name: repo.license.name,
                  slug: repo.license.spdx_id,
                  url: repo.license.url,
                }
              : null,
            createdAt: repo.created_at,
            updatedAt: repo.updated_at,
            pushedAt: repo.pushed_at,
            starredAt,
            owner: {
              id: Number(repo.owner.id),
              username: repo.owner.login,
              avatar: repo.owner.avatar_url,
              url: repo.owner.html_url,
            },
          });
        }

        repositories.push(...repos);
        await options.onPage?.({ page, fetched: repositories.length });

        if (hitKnownBoundary || rawItems.length < 100) {
          hasNextPage = false;
        } else {
          page++;
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to fetch stars from GitHub.";
        throw createError({
          statusCode: 502,
          statusMessage: message,
        });
      }
    }

    return repositories;
  }

  async fetchReadme(owner: string, repoName: string): Promise<string | null> {
    const octokit = this.ensureOctokit();

    try {
      const response = await octokit.request("GET /repos/{owner}/{repo}/readme", {
        owner,
        repo: repoName,
        headers: {
          accept: "application/vnd.github.raw+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });

      return typeof response.data === "string" ? response.data : null;
    } catch (error: unknown) {
      const status = (error as { status?: number })?.status;
      if (status === 404) {
        return null;
      }
      throw createError({
        statusCode: 502,
        statusMessage: "Failed to fetch repository README from GitHub.",
      });
    }
  }

  async fetchReleases(owner: string, repoName: string): Promise<GitHubRelease[]> {
    const octokit = this.ensureOctokit();

    try {
      const response = await octokit.request("GET /repos/{owner}/{repo}/releases", {
        owner,
        repo: repoName,
        per_page: 10,
        headers: {
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });

      return response.data.map((rel) => ({
        id: Number(rel.id),
        tagName: rel.tag_name,
        name: rel.name || rel.tag_name,
        body: rel.body ?? null,
        url: rel.html_url,
        prerelease: Boolean(rel.prerelease),
        publishedAt: rel.published_at ?? rel.created_at ?? null,
        author: rel.author
          ? {
              username: rel.author.login,
              avatar: rel.author.avatar_url,
            }
          : null,
      }));
    } catch (error: unknown) {
      const status = (error as { status?: number })?.status;
      if (status === 404) return [];
      throw createError({
        statusCode: 502,
        statusMessage: "Failed to fetch repository releases from GitHub.",
      });
    }
  }

  async unstar(owner: string, repoName: string): Promise<void> {
    const octokit = this.ensureOctokit();

    try {
      await octokit.request("DELETE /user/starred/{owner}/{repo}", {
        owner,
        repo: repoName,
        headers: {
          "X-GitHub-Api-Version": "2022-11-28",
        },
      });
    } catch (error: unknown) {
      const status = (error as { status?: number })?.status;
      if (status === 404) return;
      throw createError({
        statusCode: 502,
        statusMessage: "Failed to unstar repository on GitHub.",
      });
    }
  }

  async store(
    userId: string,
    stars: Repository[],
    mode: SyncStarsMode = "full",
  ): Promise<{ total: number; added: number; updated: number; removed: number }> {
    const database = useDatabase();
    const now = new Date();

    const existingRows = await database
      .select({ repoId: star.repoId })
      .from(star)
      .where(eq(star.userId, userId));

    const existingIds = new Set(existingRows.map((row) => row.repoId));
    const fetchedIds = stars.map((item) => item.id);

    const chunkSize = 100;
    for (let i = 0; i < stars.length; i += chunkSize) {
      const chunk = stars.slice(i, i + chunkSize);

      await database
        .insert(repository)
        .values(
          chunk.map((repo) => ({
            id: repo.id,
            name: repo.name,
            fullName: repo.fullname,
            description: repo.description,
            url: repo.url,
            homepage: repo.homepage || null,
            archived: repo.archived,
            forks: repo.forks,
            stars: repo.stars,
            language: repo.language,
            branch: repo.branch ?? null,
            git: repo.git,
            topics: repo.topics,
            licenseName: repo.license?.name ?? null,
            licenseSlug: repo.license?.slug ?? null,
            licenseUrl: repo.license?.url ?? null,
            repositoryCreatedAt: repo.createdAt ? new Date(repo.createdAt) : null,
            repositoryUpdatedAt: repo.updatedAt ? new Date(repo.updatedAt) : null,
            repositoryPushedAt: repo.pushedAt ? new Date(repo.pushedAt) : null,
            ownerId: repo.owner.id,
            ownerUsername: repo.owner.username,
            ownerAvatar: repo.owner.avatar,
            ownerUrl: repo.owner.url,
            syncedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: repository.id,
          set: {
            name: sql`excluded.name`,
            fullName: sql`excluded.full_name`,
            description: sql`excluded.description`,
            url: sql`excluded.url`,
            homepage: sql`excluded.homepage`,
            archived: sql`excluded.archived`,
            forks: sql`excluded.forks`,
            stars: sql`excluded.stars`,
            language: sql`excluded.language`,
            branch: sql`excluded.branch`,
            git: sql`excluded.git`,
            topics: sql`excluded.topics`,
            licenseName: sql`excluded.license_name`,
            licenseSlug: sql`excluded.license_slug`,
            licenseUrl: sql`excluded.license_url`,
            repositoryCreatedAt: sql`excluded.repository_created_at`,
            repositoryUpdatedAt: sql`excluded.repository_updated_at`,
            repositoryPushedAt: sql`excluded.repository_pushed_at`,
            ownerId: sql`excluded.owner_id`,
            ownerUsername: sql`excluded.owner_username`,
            ownerAvatar: sql`excluded.owner_avatar`,
            ownerUrl: sql`excluded.owner_url`,
            syncedAt: now,
            updatedAt: now,
          },
        });

      await database
        .insert(star)
        .values(
          chunk.map((repo) => ({
            userId,
            repoId: repo.id,
            starredAt: repo.starredAt ? new Date(repo.starredAt) : now,
          })),
        )
        .onConflictDoUpdate({
          target: [star.userId, star.repoId],
          set: {
            starredAt: sql`excluded.starred_at`,
            updatedAt: now,
          },
        });
    }

    let removed = 0;
    if (mode === "full") {
      if (fetchedIds.length === 0) {
        if (existingIds.size > 0) {
          await database.delete(star).where(eq(star.userId, userId));
          removed = existingIds.size;
        }
      } else {
        const removedRows = await database
          .delete(star)
          .where(and(eq(star.userId, userId), notInArray(star.repoId, fetchedIds)))
          .returning({ repoId: star.repoId });
        removed = removedRows.length;
      }
    }

    let added = 0;
    let updated = 0;
    for (const id of fetchedIds) {
      if (existingIds.has(id)) updated++;
      else added++;
    }

    const total = mode === "full" ? fetchedIds.length : existingIds.size + added;

    return {
      total,
      added,
      updated,
      removed,
    };
  }
}
