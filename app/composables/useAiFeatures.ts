import type { AiIndexResult, AiStatus } from "~~/shared/types/astral";

export const AI_QUERY_KEYS = {
  status: ["ai", "status"] as const,
  similar: (repoId: string) => ["ai", "similar", repoId] as const,
  duplicates: ["ai", "duplicates"] as const,
};

export function useAiFeatures() {
  const queryCache = useQueryCache();
  const requestFetch = useRequestFetch();
  const toast = useToast();

  const aiStatusQuery = useQuery<AiStatus>({
    key: () => [...AI_QUERY_KEYS.status],
    query: () => requestFetch<AiStatus>("/api/ai/status"),
    staleTime: 30_000,
  });

  const indexing = shallowRef(false);
  const stopRequested = shallowRef(false);

  async function indexAllPending(options: { force?: boolean; silent?: boolean } = {}) {
    if (indexing.value) return;
    indexing.value = true;
    stopRequested.value = false;

    let totalProcessed = 0;
    let forceFirst = Boolean(options.force);

    try {
      while (!stopRequested.value) {
        const result = await $fetch<AiIndexResult>("/api/ai/index", {
          method: "POST",
          body: { limit: 80, force: forceFirst },
        });
        forceFirst = false;
        totalProcessed += result.processed;

        const current = queryCache.getQueryData<AiStatus>([...AI_QUERY_KEYS.status]);
        if (current) {
          queryCache.setQueryData<AiStatus>([...AI_QUERY_KEYS.status], {
            ...current,
            indexedRepos: result.indexedRepos,
            pendingRepos: result.pendingRepos,
            totalRepos: result.totalRepos,
          });
        }

        if (result.pendingRepos === 0 || result.processed === 0) {
          break;
        }
      }

      await queryCache.invalidateQueries({ key: [...AI_QUERY_KEYS.status] });

      if (!options.silent && totalProcessed > 0) {
        toast.add({
          title: stopRequested.value ? "AI indexing paused" : "AI index up to date",
          description: `Embedded ${totalProcessed.toLocaleString()} repositories with Gemini.`,
          color: "success",
          icon: "i-lucide-sparkles",
        });
      }
    } catch (error) {
      toast.add({
        title: "AI indexing failed",
        description: error instanceof Error ? error.message : "Could not generate embeddings.",
        color: "error",
        icon: "i-lucide-alert-circle",
      });
    } finally {
      indexing.value = false;
      stopRequested.value = false;
    }
  }

  function stopIndexing() {
    stopRequested.value = true;
  }

  return {
    aiStatusQuery,
    indexing: readonly(indexing),
    indexAllPending,
    stopIndexing,
  };
}
