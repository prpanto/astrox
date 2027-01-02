<script setup lang="ts">
import type { AiStatus, DuplicateCluster } from "~~/shared/types/astral";
import { getLanguageColor } from "~~/shared/utils/languages";

const open = defineModel<boolean>("open", { default: false });

const { aiStatus, indexing, unstarring = false } = defineProps<{
  aiStatus: AiStatus | null;
  indexing: boolean;
  unstarring?: boolean;
}>();

const emit = defineEmits<{
  selectRepo: [repoId: string];
  unstar: [repoId: string];
  startIndex: [];
  stopIndex: [];
}>();

const threshold = shallowRef(0.8);
const thresholdOptions = [
  { label: "Broad (75%+)", value: 0.75 },
  { label: "Balanced (80%+)", value: 0.8 },
  { label: "Strict (85%+)", value: 0.85 },
];

const requestFetch = useRequestFetch();

const duplicatesQuery = useQuery<{
  clusters: DuplicateCluster[];
  indexedRepos: number;
  totalRepos: number;
}>({
  key: () => ["ai", "duplicates", threshold.value],
  enabled: () => import.meta.client && open.value,
  query: () =>
    requestFetch<{
      clusters: DuplicateCluster[];
      indexedRepos: number;
      totalRepos: number;
    }>(`/api/ai/duplicates?threshold=${threshold.value}`),
  staleTime: 60_000,
});

function formatDate(iso: string | null): string {
  if (!iso) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function handleInspect(repoId: string) {
  emit("selectRepo", repoId);
  open.value = false;
}

function handleUnstar(repoId: string) {
  emit("unstar", repoId);
  void duplicatesQuery.refetch();
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Overlapping & Duplicate Repositories"
    description="Clusters of starred repositories with highly similar purpose found via pgvector — zero extra AI calls."
    :ui="{ content: 'max-w-3xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <UButton
              v-for="opt in thresholdOptions"
              :key="opt.value"
              :label="opt.label"
              size="xs"
              :color="threshold === opt.value ? 'primary' : 'neutral'"
              :variant="threshold === opt.value ? 'soft' : 'ghost'"
              @click="threshold = opt.value"
            />
          </div>

          <div class="flex items-center gap-2 text-xs text-muted">
            <span v-if="aiStatus" class="tabular-nums">
              {{ aiStatus.indexedRepos.toLocaleString() }} / {{ aiStatus.totalRepos.toLocaleString() }} indexed
            </span>
            <UButton
              v-if="indexing"
              label="Pause"
              size="xs"
              color="neutral"
              variant="soft"
              @click="emit('stopIndex')"
            />
            <UButton
              v-else-if="aiStatus && aiStatus.pendingRepos > 0"
              label="Index more"
              icon="i-lucide-zap"
              size="xs"
              color="primary"
              variant="soft"
              @click="emit('startIndex')"
            />
          </div>
        </div>

        <div v-if="duplicatesQuery.isPending.value" class="space-y-3">
          <USkeleton v-for="i in 3" :key="i" class="h-32 w-full" />
        </div>

        <div
          v-else-if="!duplicatesQuery.data.value || duplicatesQuery.data.value.indexedRepos < 2"
          class="py-8"
        >
          <UEmpty
            icon="i-lucide-layers"
            title="Index your stars first"
            description="Generate embeddings for your starred repositories so pgvector can detect overlapping libraries."
            :actions="[
              {
                label: 'Index Stars with Gemini',
                icon: 'i-lucide-zap',
                color: 'primary',
                loading: indexing,
                onClick: () => emit('startIndex'),
              },
            ]"
          />
        </div>

        <div
          v-else-if="duplicatesQuery.data.value.clusters.length === 0"
          class="py-8"
        >
          <UEmpty
            icon="i-lucide-check-circle-2"
            title="No overlapping clusters found"
            description="Try switching to Broad (75%+) similarity or indexing more of your starred repositories."
          />
        </div>

        <div v-else class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div
            v-for="cluster in duplicatesQuery.data.value.clusters"
            :key="cluster.id"
            class="rounded-xl border border-default bg-elevated/30 p-3.5 space-y-2.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <UBadge
                  :label="`${Math.round(cluster.avgSimilarity * 100)}% overlap`"
                  color="warning"
                  variant="subtle"
                  size="xs"
                />
                <UBadge
                  :label="`${cluster.repos.length} repos`"
                  color="neutral"
                  variant="subtle"
                  size="xs"
                />
                <span
                  v-for="topic in cluster.sharedTopics"
                  :key="topic"
                  class="text-[11px] text-muted"
                >
                  #{{ topic }}
                </span>
              </div>
            </div>

            <div class="divide-y divide-default/60">
              <div
                v-for="(repo, idx) in cluster.repos"
                :key="repo.repoId"
                class="py-2.5 first:pt-1 last:pb-0 flex items-start justify-between gap-3"
              >
                <div class="min-w-0 flex-1 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <UAvatar :src="repo.ownerAvatar" :alt="repo.fullName" size="2xs" />
                    <button
                      type="button"
                      class="font-mono text-xs font-semibold text-highlighted hover:text-primary truncate transition-colors"
                      @click="handleInspect(repo.repoId)"
                    >
                      {{ repo.fullName }}
                    </button>
                    <UBadge
                      v-if="idx === 0"
                      label="Most popular"
                      color="success"
                      variant="subtle"
                      size="xs"
                    />
                    <UBadge
                      v-if="repo.archived"
                      label="Archived"
                      color="warning"
                      variant="subtle"
                      size="xs"
                    />
                  </div>

                  <p v-if="repo.description" class="text-xs text-muted line-clamp-2">
                    {{ repo.description }}
                  </p>

                  <div class="flex flex-wrap items-center gap-3 text-[11px] text-muted">
                    <span class="inline-flex items-center gap-1 tabular-nums text-toned">
                      <UIcon name="i-lucide-star" class="size-3 text-amber-400" />
                      {{ repo.stars.toLocaleString() }}
                    </span>
                    <span v-if="repo.language" class="inline-flex items-center gap-1">
                      <span
                        class="size-2 rounded-full"
                        :style="{ backgroundColor: getLanguageColor(repo.language) }"
                      />
                      {{ repo.language }}
                    </span>
                    <span>Pushed {{ formatDate(repo.repositoryPushedAt) }}</span>
                  </div>
                </div>

                <div class="flex items-center gap-1 shrink-0">
                  <UButton
                    label="Inspect"
                    size="xs"
                    color="neutral"
                    variant="ghost"
                    @click="handleInspect(repo.repoId)"
                  />
                  <UButton
                    icon="i-lucide-star-off"
                    size="xs"
                    color="error"
                    variant="ghost"
                    :loading="unstarring"
                    title="Unstar on GitHub"
                    @click="handleUnstar(repo.repoId)"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end w-full">
        <UButton label="Done" color="neutral" variant="ghost" @click="open = false" />
      </div>
    </template>
  </UModal>
</template>
