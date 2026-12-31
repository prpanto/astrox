import type {
  AstralExportPayload,
  PredicateFilter,
  PredicateRule,
  StarredRepo,
  SyncStarsMode,
  SyncStarsResult,
  TagItem,
  TagSummary,
} from "~~/shared/types/astral";

export const ASTRAL_QUERY_KEYS = {
  stars: ["stars"] as const,
  tags: ["tags"] as const,
  predicates: ["predicates"] as const,
  readme: (repoId: string) => ["readme", repoId] as const,
  releases: (repoId: string) => ["releases", repoId] as const,
};

export function useAstralData() {
  const queryCache = useQueryCache();
  const toast = useToast();
  const requestFetch = useRequestFetch();

  const starsQuery = useQuery<StarredRepo[]>({
    key: () => [...ASTRAL_QUERY_KEYS.stars],
    query: () => requestFetch<StarredRepo[]>("/api/stars"),
    staleTime: 30_000,
  });

  const tagsQuery = useQuery<TagItem[]>({
    key: () => [...ASTRAL_QUERY_KEYS.tags],
    query: () => requestFetch<TagItem[]>("/api/tags"),
    staleTime: 30_000,
  });

  const predicatesQuery = useQuery<PredicateFilter[]>({
    key: () => [...ASTRAL_QUERY_KEYS.predicates],
    query: () => requestFetch<PredicateFilter[]>("/api/predicates"),
    staleTime: 30_000,
  });

  function invalidateCoreQueries() {
    void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.stars] });
    void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
  }

  const syncStarsMutation = useMutation({
    mutation: (mode: SyncStarsMode = "quick") =>
      $fetch<SyncStarsResult>("/api/stars/sync", {
        method: "POST",
        body: { mode },
      }),
    onSuccess(result) {
      invalidateCoreQueries();
      const autoTagNote =
        result.autoTagged > 0 ? ` · ${result.autoTagged} auto-tagged` : "";
      toast.add({
        title: result.mode === "quick" ? "Quick sync complete" : "Full GitHub sync complete",
        description: `${result.total.toLocaleString()} stars (${result.added} new, ${result.removed} removed${autoTagNote}).`,
        color: "success",
        icon: "i-lucide-refresh-cw",
      });
    },
    onError(error) {
      toast.add({
        title: "Sync failed",
        description: error instanceof Error ? error.message : "Could not sync stars from GitHub.",
        color: "error",
        icon: "i-lucide-alert-circle",
      });
    },
  });

  const bulkStarsMutation = useMutation({
    mutation: (
      payload:
        | { action: "add_tags"; repoIds: string[]; tagIds: string[] }
        | { action: "remove_tags"; repoIds: string[]; tagIds: string[] }
        | { action: "unstar"; repoIds: string[] },
    ) =>
      $fetch<{ action: string; affected: number }>("/api/stars/bulk", {
        method: "POST",
        body: payload,
      }),
    onSuccess(result) {
      invalidateCoreQueries();
      const verb =
        result.action === "unstar"
          ? "Unstarred"
          : result.action === "add_tags"
            ? "Tagged"
            : "Removed tags from";
      toast.add({
        title: `${verb} ${result.affected} ${result.affected === 1 ? "repository" : "repositories"}`,
        color: result.action === "unstar" ? "neutral" : "success",
        icon: result.action === "unstar" ? "i-lucide-star-off" : "i-lucide-tags",
      });
    },
    onError(error) {
      toast.add({
        title: "Bulk action failed",
        description: error instanceof Error ? error.message : "Please try again.",
        color: "error",
      });
    },
  });

  const autoTagTopicsMutation = useMutation({
    mutation: (topics: string[]) =>
      $fetch<{ tagsCreated: number; reposTagged: number; assignmentsCreated: number }>(
        "/api/tags/auto-topics",
        {
          method: "POST",
          body: { topics },
        },
      ),
    onSuccess(result) {
      invalidateCoreQueries();
      toast.add({
        title: "Auto-tagged from GitHub topics",
        description: `${result.tagsCreated} new tags created · ${result.reposTagged} repos tagged (${result.assignmentsCreated} assignments).`,
        color: "success",
        icon: "i-lucide-wand-sparkles",
      });
    },
    onError(error) {
      toast.add({
        title: "Auto-tag failed",
        description: error instanceof Error ? error.message : "Could not auto-tag from topics.",
        color: "error",
      });
    },
  });

  const updateStarTagsMutation = useMutation({
    mutation: (
      payload:
        | { repoId: string; tagIds: string[] }
        | { repoId: string; addTagId: string }
        | { repoId: string; removeTagId: string },
    ) => {
      const { repoId, ...body } = payload;
      return $fetch<{ repoId: string; tags: TagSummary[] }>(
        `/api/stars/${encodeURIComponent(repoId)}/tags`,
        {
          method: "PUT",
          body,
        },
      );
    },
    onSuccess(data) {
      const current = queryCache.getQueryData<StarredRepo[]>([...ASTRAL_QUERY_KEYS.stars]);
      if (current) {
        queryCache.setQueryData(
          [...ASTRAL_QUERY_KEYS.stars],
          current.map((s) => (s.id === data.repoId ? { ...s, tags: data.tags } : s)),
        );
      }
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
    },
    onError(error) {
      toast.add({
        title: "Tag update failed",
        description: error instanceof Error ? error.message : "Could not update repository tags.",
        color: "error",
      });
    },
  });

  const unstarRepoMutation = useMutation({
    mutation: (repoId: string) =>
      $fetch<{ removed: boolean; repoId: string }>(`/api/stars/${encodeURIComponent(repoId)}`, {
        method: "DELETE",
      }),
    onSuccess(data) {
      const current = queryCache.getQueryData<StarredRepo[]>([...ASTRAL_QUERY_KEYS.stars]);
      if (current) {
        queryCache.setQueryData(
          [...ASTRAL_QUERY_KEYS.stars],
          current.filter((s) => s.id !== data.repoId),
        );
      }
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
      toast.add({
        title: "Repository unstarred",
        description: "Removed from your GitHub stars.",
        color: "neutral",
        icon: "i-lucide-star-off",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not unstar repository",
        description: error instanceof Error ? error.message : "GitHub request failed.",
        color: "error",
      });
    },
  });

  const createTagMutation = useMutation({
    mutation: (body: { name: string; color?: string; description?: string | null }) =>
      $fetch<TagItem>("/api/tags", { method: "POST", body }),
    onSuccess(created) {
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
      toast.add({
        title: `Created tag "${created.name}"`,
        color: "success",
        icon: "i-lucide-tag",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not create tag",
        description: error instanceof Error ? error.message : "Check that the tag name is unique.",
        color: "error",
      });
    },
  });

  const updateTagMutation = useMutation({
    mutation: ({
      id,
      ...body
    }: {
      id: string;
      name?: string;
      color?: string;
      description?: string | null;
    }) => $fetch(`/api/tags/${encodeURIComponent(id)}`, { method: "PATCH", body }),
    onSuccess() {
      invalidateCoreQueries();
      toast.add({
        title: "Tag updated",
        color: "success",
        icon: "i-lucide-check",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not update tag",
        description: error instanceof Error ? error.message : "Please try again.",
        color: "error",
      });
    },
  });

  const deleteTagMutation = useMutation({
    mutation: (id: string) =>
      $fetch(`/api/tags/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess() {
      invalidateCoreQueries();
      toast.add({
        title: "Tag deleted",
        color: "neutral",
        icon: "i-lucide-trash-2",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not delete tag",
        description: error instanceof Error ? error.message : "Please try again.",
        color: "error",
      });
    },
  });

  const reorderTagsMutation = useMutation({
    mutation: (tagIds: string[]) =>
      $fetch("/api/tags/reorder", { method: "PUT", body: { tagIds } }),
    onSuccess() {
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.tags] });
    },
  });

  const createPredicateMutation = useMutation({
    mutation: (body: {
      name: string;
      description?: string | null;
      icon?: string;
      matchMode: "all" | "any";
      rules: PredicateRule[];
      autoTagId?: string | null;
    }) => $fetch<PredicateFilter>("/api/predicates", { method: "POST", body }),
    onSuccess(created) {
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.predicates] });
      toast.add({
        title: `Smart filter "${created.name}" created`,
        color: "success",
        icon: "i-lucide-sparkles",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not create smart filter",
        description: error instanceof Error ? error.message : "Please check your rules.",
        color: "error",
      });
    },
  });

  const updatePredicateMutation = useMutation({
    mutation: ({
      id,
      ...body
    }: {
      id: string;
      name?: string;
      description?: string | null;
      icon?: string;
      matchMode?: "all" | "any";
      rules?: PredicateRule[];
      autoTagId?: string | null;
    }) => $fetch(`/api/predicates/${encodeURIComponent(id)}`, { method: "PATCH", body }),
    onSuccess() {
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.predicates] });
      toast.add({
        title: "Smart filter updated",
        color: "success",
        icon: "i-lucide-check",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not update smart filter",
        description: error instanceof Error ? error.message : "Please try again.",
        color: "error",
      });
    },
  });

  const applyPredicateAutoTagMutation = useMutation({
    mutation: (predicateId: string) =>
      $fetch<{ applied: number }>(`/api/predicates/${encodeURIComponent(predicateId)}/apply`, {
        method: "POST",
      }),
    onSuccess(result) {
      invalidateCoreQueries();
      toast.add({
        title:
          result.applied > 0
            ? `Auto-tagged ${result.applied} ${result.applied === 1 ? "repository" : "repositories"}`
            : "All matching repositories already have this tag",
        color: result.applied > 0 ? "success" : "neutral",
        icon: "i-lucide-sparkles",
      });
    },
    onError(error) {
      toast.add({
        title: "Could not apply auto-tag",
        description: error instanceof Error ? error.message : "Please try again.",
        color: "error",
      });
    },
  });

  const deletePredicateMutation = useMutation({
    mutation: (id: string) =>
      $fetch(`/api/predicates/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess() {
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.predicates] });
      toast.add({
        title: "Smart filter deleted",
        color: "neutral",
        icon: "i-lucide-trash-2",
      });
    },
  });

  const importBackupMutation = useMutation({
    mutation: (payload: AstralExportPayload | Record<string, unknown>) =>
      $fetch<{ tagsImported: number; starsUpdated: number; predicatesImported: number }>(
        "/api/import",
        {
          method: "POST",
          body: payload,
        },
      ),
    onSuccess(result) {
      invalidateCoreQueries();
      void queryCache.invalidateQueries({ key: [...ASTRAL_QUERY_KEYS.predicates] });
      toast.add({
        title: "Backup imported",
        description: `${result.tagsImported} tags, ${result.starsUpdated} repos updated, ${result.predicatesImported} smart filters.`,
        color: "success",
        icon: "i-lucide-upload",
      });
    },
    onError(error) {
      toast.add({
        title: "Import failed",
        description: error instanceof Error ? error.message : "Invalid backup JSON format.",
        color: "error",
      });
    },
  });

  return {
    starsQuery,
    tagsQuery,
    predicatesQuery,
    syncStarsMutation,
    bulkStarsMutation,
    autoTagTopicsMutation,
    updateStarTagsMutation,
    unstarRepoMutation,
    createTagMutation,
    updateTagMutation,
    deleteTagMutation,
    reorderTagsMutation,
    createPredicateMutation,
    updatePredicateMutation,
    applyPredicateAutoTagMutation,
    deletePredicateMutation,
    importBackupMutation,
  };
}
