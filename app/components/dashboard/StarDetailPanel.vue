<script setup lang="ts">
import type { TabsItem } from "@nuxt/ui";
import type {
  GitHubRelease,
  RepoSummaryResult,
  SimilarRepoItem,
  StarredRepo,
  TagItem,
} from "~~/shared/types/astral";
import { getLanguageColor } from "~~/shared/utils/languages";

const {
  star,
  allTags,
  updatingTags = false,
  unstarring = false,
} = defineProps<{
  star: StarredRepo | null;
  allTags: TagItem[];
  updatingTags?: boolean;
  unstarring?: boolean;
}>();

const activeTab = defineModel<"readme" | "releases">("activeTab", {
  default: "readme",
});

const emit = defineEmits<{
  addTag: [payload: { repoId: string; tagId: string }];
  removeTag: [payload: { repoId: string; tagId: string }];
  createAndAttachTag: [payload: { repoId: string; name: string }];
  selectTag: [tagId: string];
  selectTopic: [topic: string];
  selectRepo: [repoId: string];
  unstar: [repoId: string];
  closeMobile: [];
}>();

const toast = useToast();
const { copy } = useClipboard();
const requestFetch = useRequestFetch();
const confirmUnstarOpen = shallowRef(false);
const selectedTagToAdd = ref<{ label: string; value: string } | undefined>(undefined);
const tagInputContainerRef = useTemplateRef<HTMLElement>("tagInputContainer");

const currentRepoId = computed(() => star?.id ?? "");

const readmeQuery = useQuery<{ readme: string | null; fetchedAt: string | null }>({
  key: () => ["readme", currentRepoId.value],
  enabled: () => import.meta.client && Boolean(currentRepoId.value),
  query: () =>
    requestFetch<{ readme: string | null; fetchedAt: string | null }>(
      `/api/stars/${encodeURIComponent(currentRepoId.value)}/readme`,
    ),
  staleTime: 1000 * 60 * 10,
});

const releasesQuery = useQuery<GitHubRelease[]>({
  key: () => ["releases", currentRepoId.value],
  enabled: () => import.meta.client && Boolean(currentRepoId.value) && activeTab.value === "releases",
  query: () =>
    requestFetch<GitHubRelease[]>(
      `/api/stars/${encodeURIComponent(currentRepoId.value)}/releases`,
    ),
  staleTime: 1000 * 60 * 15,
});

const similarQuery = useQuery<SimilarRepoItem[]>({
  key: () => ["ai", "similar", currentRepoId.value],
  enabled: () => import.meta.client && Boolean(currentRepoId.value),
  query: () =>
    requestFetch<SimilarRepoItem[]>(
      `/api/stars/${encodeURIComponent(currentRepoId.value)}/similar`,
    ),
  staleTime: 1000 * 60 * 10,
});

const summaryQuery = useQuery<RepoSummaryResult | null>({
  key: () => ["ai", "summary", currentRepoId.value],
  enabled: () => import.meta.client && Boolean(currentRepoId.value),
  query: () =>
    requestFetch<RepoSummaryResult | null>(
      `/api/stars/${encodeURIComponent(currentRepoId.value)}/summary`,
    ),
  staleTime: 1000 * 60 * 30,
});

const generatingSummary = shallowRef(false);
const releaseSummaries = ref<Record<number, string>>({});
const summarizingReleaseId = shallowRef<number | null>(null);

watch(currentRepoId, () => {
  releaseSummaries.value = {};
  summarizingReleaseId.value = null;
});

async function generateSummary(refresh = false) {
  if (!star || generatingSummary.value) return;
  generatingSummary.value = true;
  try {
    const queryCache = useQueryCache();
    const res = await $fetch<RepoSummaryResult>(
      `/api/stars/${encodeURIComponent(star.id)}/summary`,
      {
        method: "POST",
        body: { refresh },
      },
    );
    queryCache.setQueryData(["ai", "summary", star.id], res);
  } catch (error) {
    toast.add({
      title: "Could not summarize README",
      description:
        (error as { data?: { statusMessage?: string }; message?: string })?.data?.statusMessage ||
        (error instanceof Error ? error.message : "AI request failed."),
      color: "error",
    });
  } finally {
    generatingSummary.value = false;
  }
}

async function summarizeRelease(release: GitHubRelease) {
  if (!star || !release.body || summarizingReleaseId.value !== null) return;
  summarizingReleaseId.value = release.id;
  try {
    const res = await $fetch<{ summary: string }>(
      `/api/stars/${encodeURIComponent(star.id)}/release-summary`,
      {
        method: "POST",
        body: {
          repoFullName: star.fullName,
          tagName: release.tagName,
          releaseName: release.name,
          body: release.body,
        },
      },
    );
    releaseSummaries.value = {
      ...releaseSummaries.value,
      [release.id]: res.summary,
    };
  } catch (error) {
    toast.add({
      title: "Could not summarize release",
      description:
        (error as { data?: { statusMessage?: string }; message?: string })?.data?.statusMessage ||
        (error instanceof Error ? error.message : "AI request failed."),
      color: "error",
    });
  } finally {
    summarizingReleaseId.value = null;
  }
}

const refreshingReadme = shallowRef(false);

async function refreshReadme() {
  if (!star) return;
  refreshingReadme.value = true;
  try {
    const queryCache = useQueryCache();
    const fresh = await $fetch<{ readme: string | null; fetchedAt: string | null }>(
      `/api/stars/${encodeURIComponent(star.id)}/readme?refresh=true`,
    );
    queryCache.setQueryData(["readme", star.id], fresh);
    toast.add({
      title: "README refreshed",
      color: "success",
      icon: "i-lucide-refresh-cw",
    });
  } catch (error) {
    toast.add({
      title: "Could not refresh README",
      description: error instanceof Error ? error.message : "GitHub request failed.",
      color: "error",
    });
  } finally {
    refreshingReadme.value = false;
  }
}

const availableTagOptions = computed(() => {
  if (!star) return [];
  const attached = new Set(star.tags.map((t) => t.id));
  return allTags
    .filter((t) => !attached.has(t.id))
    .map((t) => ({
      label: t.name,
      value: t.id,
    }));
});

watch(selectedTagToAdd, (picked) => {
  if (!picked || !star) return;
  emit("addTag", { repoId: star.id, tagId: picked.value });
  selectedTagToAdd.value = undefined;
});

function handleCreateTagOption(name: string) {
  if (!star || !name.trim()) return;
  emit("createAndAttachTag", { repoId: star.id, name: name.trim() });
  selectedTagToAdd.value = undefined;
}

async function copyCloneUrl() {
  if (!star) return;
  const cloneUrl = `https://github.com/${star.fullName}.git`;
  await copy(cloneUrl);
  toast.add({
    title: "Clone URL copied",
    description: cloneUrl,
    color: "success",
    icon: "i-lucide-copy-check",
  });
}

function handleConfirmUnstar() {
  if (!star) return;
  confirmUnstarOpen.value = false;
  emit("unstar", star.id);
}

function focusTagInput() {
  const input = tagInputContainerRef.value?.querySelector("input");
  input?.focus();
}

defineExpose({
  focusTagInput,
});

const tabItems = computed<TabsItem[]>(() => [
  {
    label: "README",
    value: "readme",
    icon: "i-lucide-book-open",
  },
  {
    label: "Releases",
    value: "releases",
    icon: "i-lucide-tag",
    badge: releasesQuery.data.value?.length ? String(releasesQuery.data.value.length) : undefined,
  },
]);

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}
</script>

<template>
  <UDashboardPanel id="star-detail" class="flex-1">
    <template v-if="!star">
      <div class="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <UEmpty
          icon="i-lucide-telescope"
          title="Select a starred repository"
          description="Pick any repository from your list to inspect its README, browse releases, or attach tags. Press j / k to move through your stars or ⌘K to jump anywhere."
        />
      </div>
    </template>

    <template v-else>
      <UDashboardNavbar :toggle="false">
        <template #leading>
          <UButton
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="ghost"
            size="sm"
            class="lg:hidden"
            @click="emit('closeMobile')"
          />
          <UAvatar :src="star.owner.avatar" :alt="star.owner.username" size="sm" />
        </template>

        <template #title>
          <div class="flex items-center gap-2 min-w-0">
            <a
              :href="star.url"
              target="_blank"
              rel="noopener noreferrer"
              class="font-mono text-sm font-semibold truncate hover:text-primary transition-colors"
            >
              <span class="text-muted font-normal">{{ star.owner.username }}/</span>{{ star.name }}
            </a>
            <UBadge v-if="star.archived" label="Archived" color="warning" variant="subtle" size="xs" />
          </div>
        </template>

        <template #right>
          <UTooltip text="Copy HTTPS clone URL">
            <UButton
              icon="i-lucide-copy"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="copyCloneUrl"
            />
          </UTooltip>

          <UTooltip text="Refresh README from GitHub">
            <UButton
              icon="i-lucide-refresh-cw"
              color="neutral"
              variant="ghost"
              size="sm"
              :loading="refreshingReadme"
              @click="refreshReadme"
            />
          </UTooltip>

          <UTooltip text="Open on GitHub (o)">
            <UButton
              icon="i-simple-icons-github"
              color="neutral"
              variant="soft"
              size="sm"
              label="GitHub"
              :to="star.url"
              target="_blank"
            />
          </UTooltip>

          <UTooltip text="Unstar on GitHub">
            <UButton
              icon="i-lucide-star-off"
              color="error"
              variant="ghost"
              size="sm"
              :loading="unstarring"
              @click="confirmUnstarOpen = true"
            />
          </UTooltip>
        </template>
      </UDashboardNavbar>

      <!-- Metadata & Tag Bar -->
      <div class="border-b border-default bg-elevated/30 px-5 py-3.5 space-y-3 shrink-0">
        <p v-if="star.description" class="text-sm text-toned leading-relaxed">
          {{ star.description }}
        </p>

        <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
          <span class="inline-flex items-center gap-1 text-highlighted font-medium tabular-nums">
            <UIcon name="i-lucide-star" class="size-3.5 text-amber-400" />
            {{ star.stars.toLocaleString() }}
          </span>
          <span class="inline-flex items-center gap-1 tabular-nums">
            <UIcon name="i-lucide-git-fork" class="size-3.5" />
            {{ star.forks.toLocaleString() }}
          </span>
          <span v-if="star.language" class="inline-flex items-center gap-1.5 text-toned">
            <span
              class="size-2 rounded-full"
              :style="{ backgroundColor: getLanguageColor(star.language) }"
            />
            {{ star.language }}
          </span>
          <span v-if="star.license?.slug" class="inline-flex items-center gap-1">
            <UIcon name="i-lucide-scale" class="size-3.5" />
            {{ star.license.slug }}
          </span>
          <span class="inline-flex items-center gap-1">
            <UIcon name="i-lucide-clock" class="size-3.5" />
            Starred {{ formatDate(star.starredAt) }}
          </span>
          <span v-if="star.repositoryPushedAt" class="inline-flex items-center gap-1">
            <UIcon name="i-lucide-git-commit-horizontal" class="size-3.5" />
            Pushed {{ formatDate(star.repositoryPushedAt) }}
          </span>
          <a
            v-if="star.homepage"
            :href="star.homepage"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1 text-primary hover:underline truncate max-w-xs"
          >
            <UIcon name="i-lucide-external-link" class="size-3.5 shrink-0" />
            {{ star.homepage.replace(/^https?:\/\//, '') }}
          </a>
        </div>

        <div v-if="star.topics.length" class="flex flex-wrap gap-1.5">
          <button
            v-for="topic in star.topics"
            :key="topic"
            type="button"
            class="text-[11px] px-2 py-0.5 rounded-full bg-elevated border border-default text-muted hover:text-primary hover:border-primary/50 transition-colors"
            @click="emit('selectTopic', topic)"
          >
            #{{ topic }}
          </button>
        </div>

        <!-- Tag Assignment Bar -->
        <div class="flex flex-wrap items-center gap-2 pt-1">
          <UIcon name="i-lucide-tags" class="size-4 text-muted shrink-0" />

          <span
            v-for="tag in star.tags"
            :key="tag.id"
            class="inline-flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-full text-xs font-medium bg-elevated border border-default text-highlighted"
          >
            <button
              type="button"
              class="inline-flex items-center gap-1.5 hover:text-primary transition-colors"
              @click="emit('selectTag', tag.id)"
            >
              <span
                class="size-2 rounded-full shrink-0"
                :style="{ backgroundColor: tag.color }"
              />
              {{ tag.name }}
            </button>
            <button
              type="button"
              class="p-0.5 rounded-full text-muted hover:text-highlighted hover:bg-accented/50 transition-colors"
              :aria-label="`Remove ${tag.name} tag`"
              @click="emit('removeTag', { repoId: star.id, tagId: tag.id })"
            >
              <UIcon name="i-lucide-x" class="size-3" />
            </button>
          </span>

          <div ref="tagInputContainer" class="w-48">
            <UInputMenu
              v-model="selectedTagToAdd"
              :items="availableTagOptions"
              placeholder="Add or create tag (t)..."
              create-item
              size="xs"
              variant="outline"
              :loading="updatingTags"
              @create="handleCreateTagOption"
            />
          </div>
        </div>

        <!-- Similar Starred Repositories (Zero-cost pgvector similarity) -->
        <div
          v-if="similarQuery.data.value?.length"
          class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-default/60"
        >
          <span class="inline-flex items-center gap-1 text-[11px] font-medium text-muted mr-1">
            <UIcon name="i-lucide-sparkles" class="size-3 text-primary" />
            Similar in your stars:
          </span>
          <button
            v-for="sim in similarQuery.data.value"
            :key="sim.repoId"
            type="button"
            class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs bg-default border border-default hover:border-primary/60 text-toned hover:text-primary transition-colors"
            :title="sim.description || sim.fullName"
            @click="emit('selectRepo', sim.repoId)"
          >
            <UAvatar :src="sim.ownerAvatar" :alt="sim.fullName" size="3xs" />
            <span class="font-mono text-[11px]">{{ sim.fullName }}</span>
            <span class="text-[10px] text-muted tabular-nums">
              {{ Math.round(sim.similarity * 100) }}%
            </span>
          </button>
        </div>
      </div>

      <!-- README / Releases Tabs -->
      <div class="flex items-center justify-between px-5 border-b border-default bg-default shrink-0">
        <UTabs
          v-model="activeTab"
          :items="tabItems"
          variant="link"
          :content="false"
          size="sm"
        />

        <span class="text-[11px] text-muted hidden sm:inline">
          <UKbd value="r" size="sm" /> README · <UKbd value="l" size="sm" /> Releases
        </span>
      </div>

      <!-- Active Tab Content -->
      <div v-if="activeTab === 'readme'" class="flex-1 overflow-y-auto p-6 space-y-5">
        <!-- Cached AI TL;DR Card -->
        <div class="max-w-4xl">
          <div
            v-if="summaryQuery.data.value?.summary"
            class="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-2"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <UIcon name="i-lucide-sparkles" class="size-3.5" />
                <span>AI TL;DR</span>
                <UBadge
                  v-if="summaryQuery.data.value.cached"
                  label="Cached"
                  color="neutral"
                  variant="subtle"
                  size="xs"
                />
              </div>
              <UTooltip text="Regenerate TL;DR">
                <UButton
                  icon="i-lucide-refresh-cw"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  :loading="generatingSummary"
                  @click="generateSummary(true)"
                />
              </UTooltip>
            </div>
            <DashboardMarkdownView :content="summaryQuery.data.value.summary" />
          </div>

          <div
            v-else
            class="rounded-lg border border-dashed border-default bg-elevated/30 px-3.5 py-2 flex items-center justify-between gap-2"
          >
            <span class="text-xs text-muted flex items-center gap-1.5">
              <UIcon name="i-lucide-sparkles" class="size-3.5 text-primary shrink-0" />
              Get a 3-bullet AI summary of this repository (cached for future visits)
            </span>
            <UButton
              label="Summarize"
              icon="i-lucide-sparkles"
              size="xs"
              color="primary"
              variant="soft"
              :loading="generatingSummary"
              @click="generateSummary(false)"
            />
          </div>
        </div>

        <div v-if="readmeQuery.isPending.value" class="space-y-4 max-w-3xl">
          <USkeleton class="h-8 w-2/3" />
          <USkeleton class="h-4 w-full" />
          <USkeleton class="h-4 w-5/6" />
          <USkeleton class="h-32 w-full" />
          <USkeleton class="h-4 w-3/4" />
        </div>

        <div v-else-if="readmeQuery.error.value" class="py-12">
          <UEmpty
            icon="i-lucide-file-warning"
            title="Could not load README"
            :description="readmeQuery.error.value.message"
            :actions="[{ label: 'Retry', icon: 'i-lucide-refresh-cw', onClick: refreshReadme }]"
          />
        </div>

        <div v-else-if="readmeQuery.data.value?.readme" class="max-w-4xl">
          <DashboardMarkdownView
            :content="readmeQuery.data.value.readme"
            :owner="star.owner.username"
            :repo="star.name"
            :branch="star.branch"
          />
        </div>

        <div v-else class="py-12">
          <UEmpty
            icon="i-lucide-file-x"
            title="No README found"
            description="This repository doesn't publish a README file on its default branch."
          />
        </div>
      </div>

      <div v-else class="flex-1 overflow-y-auto p-6">
        <div v-if="releasesQuery.isPending.value" class="space-y-4 max-w-3xl">
          <USkeleton v-for="i in 3" :key="i" class="h-28 w-full" />
        </div>

        <div v-else-if="releasesQuery.error.value" class="py-12">
          <UEmpty
            icon="i-lucide-alert-circle"
            title="Could not load releases"
            :description="releasesQuery.error.value.message"
          />
        </div>

        <div v-else-if="releasesQuery.data.value?.length" class="space-y-4 max-w-4xl">
          <div
            v-for="release in releasesQuery.data.value"
            :key="release.id"
            class="rounded-xl border border-default bg-elevated/30 p-5 space-y-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <a
                  :href="release.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-base font-semibold text-highlighted hover:text-primary transition-colors truncate"
                >
                  {{ release.name }}
                </a>
                <UBadge :label="release.tagName" color="primary" variant="subtle" size="xs" />
                <UBadge
                  v-if="release.prerelease"
                  label="Pre-release"
                  color="warning"
                  variant="subtle"
                  size="xs"
                />
              </div>

              <div class="flex items-center gap-2 text-xs text-muted">
                <UButton
                  v-if="release.body && release.body.length > 180 && !releaseSummaries[release.id]"
                  label="AI Summary"
                  icon="i-lucide-sparkles"
                  size="xs"
                  color="primary"
                  variant="ghost"
                  :loading="summarizingReleaseId === release.id"
                  @click="summarizeRelease(release)"
                />
                <UAvatar
                  v-if="release.author?.avatar"
                  :src="release.author.avatar"
                  :alt="release.author.username"
                  size="2xs"
                />
                <span>{{ formatDate(release.publishedAt) }}</span>
              </div>
            </div>

            <div
              v-if="releaseSummaries[release.id]"
              class="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-1.5"
            >
              <div class="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                <UIcon name="i-lucide-sparkles" class="size-3" />
                Release Highlights
              </div>
              <DashboardMarkdownView :content="releaseSummaries[release.id]!" />
            </div>

            <DashboardMarkdownView
              v-if="release.body"
              :content="release.body"
              :owner="star.owner.username"
              :repo="star.name"
              :branch="star.branch"
            />
            <p v-else class="text-xs text-muted italic">No release notes provided.</p>
          </div>
        </div>

        <div v-else class="py-12">
          <UEmpty
            icon="i-lucide-package"
            title="No published releases"
            description="This repository has not published any GitHub Releases yet."
          />
        </div>
      </div>

      <!-- Confirm Unstar Modal -->
      <UModal
        v-model:open="confirmUnstarOpen"
        title="Unstar repository?"
        :description="`This will remove ${star.fullName} from your GitHub stars and delete its local tags.`"
      >
        <template #footer>
          <div class="flex justify-end gap-2 w-full">
            <UButton
              label="Cancel"
              color="neutral"
              variant="ghost"
              @click="confirmUnstarOpen = false"
            />
            <UButton
              label="Unstar on GitHub"
              icon="i-lucide-star-off"
              color="error"
              :loading="unstarring"
              @click="handleConfirmUnstar"
            />
          </div>
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
