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
  | "data:imported"
  | "ai:index-progress"
  | "ai:indexed";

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

export interface AiStatus {
  configured: boolean;
  provider: string;
  embeddingModel: string;
  chatModel: string;
  totalRepos: number;
  indexedRepos: number;
  pendingRepos: number;
}

export interface AiIndexResult {
  processed: number;
  indexedRepos: number;
  pendingRepos: number;
  totalRepos: number;
}

export interface SemanticSearchResult {
  repoId: string;
  score: number; // 0..1 combined hybrid score
  vectorScore: number; // 0..1 cosine similarity
}

export interface AskStarsSource {
  repoId: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  url: string;
  similarity: number;
}

export interface AskStarsMessage {
  role: "user" | "assistant";
  content: string;
  sources?: AskStarsSource[];
}

export interface AskStarsResponse {
  answer: string;
  sources: AskStarsSource[];
}

export interface SimilarRepoItem {
  repoId: string;
  fullName: string;
  name: string;
  description: string | null;
  language: string | null;
  stars: number;
  archived: boolean;
  ownerAvatar: string;
  similarity: number;
}

export interface DuplicateCluster {
  id: string;
  avgSimilarity: number;
  sharedTopics: string[];
  repos: Array<{
    repoId: string;
    fullName: string;
    description: string | null;
    language: string | null;
    stars: number;
    archived: boolean;
    repositoryPushedAt: string | null;
    ownerAvatar: string;
    url: string;
  }>;
}

export interface AiTagSuggestion {
  repoId: string;
  fullName: string;
  description: string | null;
  language: string | null;
  existingTagIds: string[];
  suggestedNewTags: string[];
  reason: string;
}

export interface RepoSummaryResult {
  summary: string;
  generatedAt: string;
  cached: boolean;
}

export interface GeneratedPredicateDraft {
  name: string;
  description: string | null;
  icon: string;
  matchMode: "all" | "any";
  rules: PredicateRule[];
}
