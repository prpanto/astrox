export interface TagSummary {
  id: string;
  name: string;
  slug: string;
  color: string;
}

export interface TagItem extends TagSummary {
  description: string | null;
  sortOrder: number;
  starCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StarredRepo {
  id: string;
  name: string;
  fullName: string;
  description: string | null;
  url: string;
  homepage: string | null;
  archived: boolean;
  forks: number;
  stars: number;
  language: string | null;
  branch: string | null;
  git: string;
  topics: string[];
  hasReadme: boolean;
  license: {
    name: string | null;
    slug: string | null;
    url: string | null;
  } | null;
  owner: {
    id: number;
    username: string;
    avatar: string;
    url: string;
  };
  repositoryCreatedAt: string | null;
  repositoryUpdatedAt: string | null;
  repositoryPushedAt: string | null;
  starredAt: string;
  syncedAt: string;
  tags: TagSummary[];
}

export interface GitHubRelease {
  id: number;
  tagName: string;
  name: string;
  body: string | null;
  url: string;
  prerelease: boolean;
  publishedAt: string | null;
  author: {
    username: string;
    avatar: string;
  } | null;
}

export type PredicateTarget =
  | "name"
  | "description"
  | "language"
  | "tag"
  | "topic"
  | "license"
  | "stars"
  | "forks"
  | "archived";

export type PredicateOperator =
  | "contains"
  | "not_contains"
  | "equals"
  | "not_equals"
  | "gt"
  | "lt"
  | "is_empty"
  | "is_not_empty";

export interface PredicateRule {
  id: string;
  target: PredicateTarget;
  operator: PredicateOperator;
  value: string;
}

export interface PredicateFilter {
  id: string;
  name: string;
  description: string | null;
  icon: string;
  matchMode: "all" | "any";
  rules: PredicateRule[];
  autoTagId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type StarSortOption =
  | "starred_desc"
  | "starred_asc"
  | "stars_desc"
  | "updated_desc"
  | "name_asc";

export type TagSortOption = "custom" | "name_asc" | "count_desc";

export type SyncStarsMode = "quick" | "full";

export type ActiveView =
  | { type: "all" }
  | { type: "untagged" }
  | { type: "archived" }
  | { type: "cleanup" }
  | { type: "tag"; tagId: string }
  | { type: "language"; language: string }
  | { type: "predicate"; predicateId: string };

export type RealtimeEventType =
  | "connected"
  | "stars:sync-start"
  | "stars:sync-progress"
  | "stars:synced"
  | "star:updated"
  | "star:removed"
  | "tag:created"
  | "tag:updated"
  | "tag:deleted"
  | "tags:reordered"
  | "predicate:changed"
  | "data:imported";

export interface SyncProgressPayload {
  page: number;
  fetched: number;
  mode?: SyncStarsMode;
  total?: number;
  added?: number;
  updated?: number;
  removed?: number;
}

export interface RealtimeEventMessage {
  id?: number;
  type: RealtimeEventType;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface SyncStarsResult {
  mode: SyncStarsMode;
  total: number;
  added: number;
  updated: number;
  removed: number;
  autoTagged: number;
}

export interface AstralExportPayload {
  version: 1;
  exportedAt: string;
  tags: Array<{
    name: string;
    slug: string;
    color: string;
    description: string | null;
    sortOrder: number;
  }>;
  stars: Array<{
    repoId: string;
    fullName: string;
    tags: string[]; // tag slugs
  }>;
  predicates: Array<{
    name: string;
    description: string | null;
    icon: string;
    matchMode: "all" | "any";
    rules: PredicateRule[];
    sortOrder: number;
  }>;
}
