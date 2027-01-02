<script setup lang="ts">
import type { CommandPaletteGroup, DropdownMenuItem } from "@nuxt/ui";
import { useVirtualizer } from "@tanstack/vue-virtual";
import type {
  ActiveView,
  AstralExportPayload,
  PredicateRule,
  StarSortOption,
  StarredRepo,
  SyncStarsMode,
} from "~~/shared/types/astral";
import { evaluatePredicate, matchesSearchQuery } from "~~/shared/utils/predicates";
import { useDashboardStore } from "~/stores/dashboard";

definePageMeta({
  middleware: ["auth"],
});

useHead({
  title: "Stars",
});

const route = useRoute();
const router = useRouter();
const { user, signOut } = useAuthSession();

const colorMode = useColorMode();
const toast = useToast();

const store = useDashboardStore();
const {
  activeView,
  searchQuery,
  sortBy,
  tagSortBy,
  selectedRepoId,
  activeDetailTab,
  bulkSelectedIds,
  tagModalOpen,
  editingTag,
  predicateModalOpen,
  editingPredicate,
  importExportOpen,
  shortcutsOpen,
  autoTopicsOpen,
  insightsOpen,
  askAiOpen,
  duplicatesOpen,
  aiAutoTagOpen,
} = storeToRefs(store);

const {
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
} = useAstralData();

const { connectionStatus, syncActive, syncPage, syncFetched } = useRealtimeSync();
const { aiStatusQuery, indexing: aiIndexing, indexAllPending, stopIndexing } = useAiFeatures();

const aiStatus = computed(() => aiStatusQuery.data.value ?? null);
const aiSearchMode = shallowRef(false);
const aiSearching = shallowRef(false);
const aiSearchScores = ref<Map<string, number>>(new Map());
const aiSearchOrderedIds = ref<string[]>([]);
let aiSearchSeq = 0;

const runSemanticSearch = useDebounceFn(async (query: string) => {
  const trimmed = query.trim();
  if (!aiSearchMode.value || trimmed.length < 2) {
    aiSearchScores.value = new Map();
    aiSearchOrderedIds.value = [];
    aiSearching.value = false;
    return;
  }

  const seq = ++aiSearchSeq;
  aiSearching.value = true;
  try {
    const res = await $fetch<{
      results: Array<{ repoId: string; score: number; vectorScore: number }>;
      indexedRepos: number;
      totalRepos: number;
    }>("/api/ai/search", {
      method: "POST",
      body: { query: trimmed, limit: 50 },
    });

    if (seq !== aiSearchSeq) return;

    const scoreMap = new Map<string, number>();
    const ids: string[] = [];
    for (const item of res.results) {
      scoreMap.set(item.repoId, item.score);
      ids.push(item.repoId);
    }
    aiSearchScores.value = scoreMap;
    aiSearchOrderedIds.value = ids;
  } catch (error) {
    if (seq !== aiSearchSeq) return;
    toast.add({
      title: "AI semantic search failed",
      description: error instanceof Error ? error.message : "Could not run semantic search.",
      color: "error",
    });
  } finally {
    if (seq === aiSearchSeq) {
      aiSearching.value = false;
    }
  }
}, 380);

watch([aiSearchMode, searchQuery], ([enabled, q]) => {
  if (!enabled || q.trim().length < 2) {
    aiSearchSeq++;
    aiSearchScores.value = new Map();
    aiSearchOrderedIds.value = [];
    aiSearching.value = false;
    return;
  }
  aiSearching.value = true;
  void runSemanticSearch(q);
});

function toggleAiSearchMode() {
  aiSearchMode.value = !aiSearchMode.value;
  if (aiSearchMode.value && aiStatus.value && aiStatus.value.indexedRepos === 0 && aiStatus.value.configured) {
    toast.add({
      title: "Index your stars for AI search",
      description: "Click 'Index Stars' below the search bar to embed your repositories with Gemini.",
      color: "info",
      icon: "i-lucide-sparkles",
    });
  }
}

const searchInputContainerRef = useTemplateRef<HTMLElement>("searchInputContainer");
const detailPanelRef = useTemplateRef<{ focusTagInput: () => void }>("detailPanel");
const listScrollRef = useTemplateRef<HTMLElement>("listScroll");

const commandSearchTerm = shallowRef("");
const confirmBulkUnstarOpen = shallowRef(false);

const stars = computed(() => starsQuery.data.value ?? []);
const tags = computed(() => tagsQuery.data.value ?? []);
const predicates = computed(() => predicatesQuery.data.value ?? []);

const isSyncing = computed(() => syncStarsMutation.isLoading.value || syncActive.value);
const bulkSelectedSet = computed(() => new Set(bulkSelectedIds.value));

// Hydrate initial view/filter state from URL query params
function parseViewFromQuery(raw: unknown): ActiveView {
  if (typeof raw !== "string" || !raw) return { type: "all" };
  if (raw === "untagged" || raw === "archived" || raw === "cleanup") {
    return { type: raw };
  }
  if (raw.startsWith("tag:") && raw.length > 4) {
    return { type: "tag", tagId: raw.slice(4) };
  }
  if (raw.startsWith("lang:") && raw.length > 5) {
    return { type: "language", language: raw.slice(5) };
  }
  if (raw.startsWith("filter:") && raw.length > 7) {
    return { type: "predicate", predicateId: raw.slice(7) };
  }
  return { type: "all" };
}

function serializeViewToQuery(view: ActiveView): string | undefined {
  switch (view.type) {
    case "all":
      return undefined;
    case "untagged":
    case "archived":
    case "cleanup":
      return view.type;
    case "tag":
      return `tag:${view.tagId}`;
    case "language":
      return `lang:${view.language}`;
    case "predicate":
      return `filter:${view.predicateId}`;
  }
}

const VALID_SORTS = new Set<StarSortOption>([
  "starred_desc",
  "starred_asc",
  "stars_desc",
  "updated_desc",
  "name_asc",
]);

if (route.query.view) {
  activeView.value = parseViewFromQuery(route.query.view);
}
if (typeof route.query.q === "string") {
  searchQuery.value = route.query.q;
}
if (typeof route.query.sort === "string" && VALID_SORTS.has(route.query.sort as StarSortOption)) {
  sortBy.value = route.query.sort as StarSortOption;
}
if (typeof route.query.repo === "string" && route.query.repo) {
  selectedRepoId.value = route.query.repo;
}

const syncQueryParams = useDebounceFn(() => {
  const nextQuery: Record<string, string> = {};
  const serializedView = serializeViewToQuery(activeView.value);
  if (serializedView) nextQuery.view = serializedView;
  if (searchQuery.value.trim()) nextQuery.q = searchQuery.value.trim();
  if (sortBy.value !== "starred_desc") nextQuery.sort = sortBy.value;
  if (selectedRepoId.value) nextQuery.repo = selectedRepoId.value;

  void router.replace({ query: nextQuery });
}, 150);

watch(
  [activeView, searchQuery, sortBy, selectedRepoId],
  () => {
    syncQueryParams();
  },
  { deep: true },
);

const activeViewTitle = computed(() => {
  const view = activeView.value;
  switch (view.type) {
    case "all":
      return "All Stars";
    case "untagged":
      return "Untagged";
    case "archived":
      return "Archived";
    case "cleanup":
      return "Needs Cleanup";
    case "language":
      return view.language;
    case "tag":
      return tags.value.find((t) => t.id === view.tagId)?.name ?? "Tag";
    case "predicate":
      return predicates.value.find((p) => p.id === view.predicateId)?.name ?? "Smart Filter";
  }
});

const twoYearsAgoMs = Date.now() - 1000 * 60 * 60 * 24 * 365 * 2;

const filteredStars = computed<StarredRepo[]>(() => {
  const view = activeView.value;
  const query = searchQuery.value;
  const useAiRanking = aiSearchMode.value && query.trim().length >= 2;

  const list = stars.value.filter((item) => {
    if (view.type === "untagged" && item.tags.length > 0) return false;
    if (view.type === "archived" && !item.archived) return false;
    if (view.type === "cleanup") {
      const isStale =
        item.repositoryPushedAt !== null &&
        new Date(item.repositoryPushedAt).getTime() < twoYearsAgoMs;
      if (!item.archived && !isStale) return false;
    }
    if (view.type === "tag" && !item.tags.some((t) => t.id === view.tagId)) return false;
    if (view.type === "language" && item.language !== view.language) return false;
    if (view.type === "predicate") {
      const pred = predicates.value.find((p) => p.id === view.predicateId);
      if (pred && !evaluatePredicate(item, pred)) return false;
    }

    if (useAiRanking) {
      return aiSearchScores.value.has(item.id);
    }

    if (query.trim() && !matchesSearchQuery(item, query)) {
      return false;
    }

    return true;
  });

  if (useAiRanking) {
    const rankIndex = new Map(aiSearchOrderedIds.value.map((id, i) => [id, i]));
    return [...list].sort(
      (a, b) => (rankIndex.get(a.id) ?? 9999) - (rankIndex.get(b.id) ?? 9999),
    );
  }

  const sorted = [...list];
  switch (sortBy.value) {
    case "starred_desc":
      sorted.sort((a, b) => b.starredAt.localeCompare(a.starredAt));
      break;
    case "starred_asc":
      sorted.sort((a, b) => a.starredAt.localeCompare(b.starredAt));
      break;
    case "stars_desc":
      sorted.sort((a, b) => b.stars - a.stars);
      break;
    case "updated_desc":
      sorted.sort((a, b) =>
        (b.repositoryPushedAt ?? "").localeCompare(a.repositoryPushedAt ?? ""),
      );
      break;
    case "name_asc":
      sorted.sort((a, b) => a.fullName.localeCompare(b.fullName));
      break;
  }

  return sorted;
});

const filteredStarIds = computed(() => filteredStars.value.map((s) => s.id));

// Virtualized Star List (handles 10,000+ stars smoothly)
const virtualizerOptions = computed(() => ({
  count: filteredStars.value.length,
  getScrollElement: () => listScrollRef.value,
  estimateSize: () => 104,
  overscan: 8,
  getItemKey: (index: number) => filteredStars.value[index]?.id ?? index,
}));

const rowVirtualizer = useVirtualizer(virtualizerOptions);
const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems());
const totalVirtualHeight = computed(() => rowVirtualizer.value.getTotalSize());

function measureVirtualRow(el: Element | ComponentPublicInstance | null) {
  if (!el) return;
  const node = el instanceof Element ? el : (el.$el as Element | null);
  if (node instanceof Element) {
    rowVirtualizer.value.measureElement(node);
  }
}

const selectedStar = computed<StarredRepo | null>(() => {
  if (!selectedRepoId.value) return null;
  return stars.value.find((s) => s.id === selectedRepoId.value) ?? null;
});

// Reset scroll when active view changes
watch(activeView, () => {
  listScrollRef.value?.scrollTo({ top: 0 });
});

// Keep desktop detail selection in sync if selected item was removed
watch(filteredStars, (list) => {
  if (selectedRepoId.value && !list.some((s) => s.id === selectedRepoId.value)) {
    if (stars.value.some((s) => s.id === selectedRepoId.value)) return;
    selectedRepoId.value = list[0]?.id ?? null;
  }
});

const sortOptions: Array<{ label: string; value: StarSortOption; icon: string }> = [
  { label: "Recently Starred", value: "starred_desc", icon: "i-lucide-clock" },
  { label: "Oldest Starred", value: "starred_asc", icon: "i-lucide-history" },
  { label: "Most Stars", value: "stars_desc", icon: "i-lucide-star" },
  { label: "Recently Pushed", value: "updated_desc", icon: "i-lucide-git-commit-horizontal" },
  { label: "Name (A–Z)", value: "name_asc", icon: "i-lucide-arrow-down-a-z" },
];

const sortMenuItems = computed<DropdownMenuItem[][]>(() => [
  sortOptions.map((opt) => ({
    label: opt.label,
    icon: sortBy.value === opt.value ? "i-lucide-check" : opt.icon,
    onSelect: () => {
      sortBy.value = opt.value;
    },
  })),
]);

function triggerSync(mode?: SyncStarsMode) {
  const effectiveMode = mode ?? (stars.value.length > 0 ? "quick" : "full");
  syncStarsMutation.mutate(effectiveMode);
}

const syncMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: "Quick Sync (new stars)",
      description: "Stops once it reaches your last synced star",
      icon: "i-lucide-zap",
      onSelect: () => triggerSync("quick"),
    },
    {
      label: "Full Re-Sync (all stars)",
      description: "Refreshes all counts, topics, and unstarred removals",
      icon: "i-lucide-refresh-cw",
      onSelect: () => triggerSync("full"),
    },
  ],
]);

// Bulk action dropdown menus
const bulkAddTagMenuItems = computed<DropdownMenuItem[][]>(() => {
  if (tags.value.length === 0) {
    return [
      [
        {
          label: "Create a tag first...",
          icon: "i-lucide-plus",
          onSelect: () => store.openCreateTag(),
        },
      ],
    ];
  }
  return [
    tags.value.map((t) => ({
      label: t.name,
      icon: "i-lucide-tag",
      onSelect: async () => {
        await bulkStarsMutation.mutateAsync({
          action: "add_tags",
          repoIds: [...bulkSelectedIds.value],
          tagIds: [t.id],
        });
        store.clearBulkSelection();
      },
    })),
  ];
});

const bulkRemoveTagMenuItems = computed<DropdownMenuItem[][]>(() => {
  if (tags.value.length === 0) return [[]];
  return [
    tags.value.map((t) => ({
      label: t.name,
      icon: "i-lucide-tag",
      onSelect: async () => {
        await bulkStarsMutation.mutateAsync({
          action: "remove_tags",
          repoIds: [...bulkSelectedIds.value],
          tagIds: [t.id],
        });
        store.clearBulkSelection();
      },
    })),
  ];
});

async function handleConfirmBulkUnstar() {
  confirmBulkUnstarOpen.value = false;
  const targets = bulkSelectedIds.value.slice(0, 100);
  if (targets.length === 0) return;

  await bulkStarsMutation.mutateAsync({
    action: "unstar",
    repoIds: targets,
  });

  if (selectedRepoId.value && targets.includes(selectedRepoId.value)) {
    selectedRepoId.value = null;
  }
  store.clearBulkSelection();
}

async function handleSignOut() {
  await signOut();
  await navigateTo("/");
}

const userMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: user.value?.name || "Account",
      description: user.value?.email || "",
      type: "label",
    },
  ],
  [
    {
      label: "Quick Sync Stars",
      icon: "i-lucide-zap",
      kbds: ["S"],
      onSelect: () => triggerSync("quick"),
    },
    {
      label: "Auto-Tag from Topics",
      icon: "i-lucide-wand-sparkles",
      onSelect: () => {
        autoTopicsOpen.value = true;
      },
    },
    {
      label: "AI Auto-Tag Untagged Stars",
      icon: "i-lucide-sparkles",
      onSelect: () => {
        aiAutoTagOpen.value = true;
      },
    },
    {
      label: "Ask My Stars (AI)",
      icon: "i-lucide-bot",
      kbds: ["A"],
      onSelect: () => {
        askAiOpen.value = true;
      },
    },
    {
      label: aiIndexing.value ? "Pause AI Indexing" : "Index Stars for AI",
      icon: "i-lucide-sparkles",
      onSelect: () => {
        if (aiIndexing.value) stopIndexing();
        else void indexAllPending();
      },
    },
    {
      label: "Find Overlapping / Duplicates",
      icon: "i-lucide-layers",
      onSelect: () => {
        duplicatesOpen.value = true;
      },
    },
    {
      label: "Library Insights",
      icon: "i-lucide-bar-chart-3",
      onSelect: () => {
        insightsOpen.value = true;
      },
    },
    {
      label: "Export / Import Data",
      icon: "i-lucide-arrow-left-right",
      onSelect: () => {
        importExportOpen.value = true;
      },
    },
    {
      label: "Keyboard Shortcuts",
      icon: "i-lucide-keyboard",
      kbds: ["?"],
      onSelect: () => {
        shortcutsOpen.value = true;
      },
    },
  ],
  [
    {
      label: colorMode.value === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode",
      icon: colorMode.value === "dark" ? "i-lucide-sun" : "i-lucide-moon",
      onSelect: () => {
        colorMode.preference = colorMode.value === "dark" ? "light" : "dark";
      },
    },
  ],
  [
    {
      label: "Sign out",
      icon: "i-lucide-log-out",
      color: "error",
      onSelect: handleSignOut,
    },
  ],
]);

// Full-library Command Palette (⌘K) — dynamically searches ALL 3,860+ stars!
const commandMatchingStars = computed(() => {
  const term = commandSearchTerm.value.trim();
  const list = term
    ? stars.value.filter((s) => matchesSearchQuery(s, term))
    : stars.value;
  return list.slice(0, 40);
});

const searchGroups = computed<CommandPaletteGroup[]>(() => [
  {
    id: "actions",
    label: "Actions",
    items: [
      {
        label: "Quick Sync GitHub Stars",
        icon: "i-lucide-zap",
        kbds: ["S"],
        onSelect: () => triggerSync("quick"),
      },
      {
        label: "Full Re-Sync GitHub Stars",
        icon: "i-lucide-refresh-cw",
        onSelect: () => triggerSync("full"),
      },
      {
        label: "Auto-Tag from GitHub Topics",
        icon: "i-lucide-wand-sparkles",
        onSelect: () => {
          autoTopicsOpen.value = true;
        },
      },
      {
        label: "AI Auto-Tag Repositories (Gemini)",
        icon: "i-lucide-sparkles",
        onSelect: () => {
          aiAutoTagOpen.value = true;
        },
      },
      {
        label: "Ask My Stars (AI RAG & Stack Builder)",
        icon: "i-lucide-bot",
        kbds: ["A"],
        onSelect: () => {
          askAiOpen.value = true;
        },
      },
      {
        label: aiSearchMode.value ? "Disable AI Semantic Search" : "Enable AI Semantic Search",
        icon: "i-lucide-sparkles",
        onSelect: () => toggleAiSearchMode(),
      },
      {
        label: aiIndexing.value ? "Pause AI Indexing" : "Index Stars for AI Embeddings",
        icon: "i-lucide-cpu",
        onSelect: () => {
          if (aiIndexing.value) stopIndexing();
          else void indexAllPending();
        },
      },
      {
        label: "Find Overlapping / Duplicate Stars (AI)",
        icon: "i-lucide-layers",
        onSelect: () => {
          duplicatesOpen.value = true;
        },
      },
      {
        label: "Library Insights",
        icon: "i-lucide-bar-chart-3",
        onSelect: () => {
          insightsOpen.value = true;
        },
      },
      {
        label: "Create New Tag",
        icon: "i-lucide-tag",
        onSelect: () => store.openCreateTag(),
      },
      {
        label: "Create Smart Filter",
        icon: "i-lucide-sparkles",
        onSelect: () => store.openCreatePredicate(),
      },
      {
        label: "Export Markdown / JSON Backup",
        icon: "i-lucide-download",
        onSelect: () => {
          importExportOpen.value = true;
        },
      },
      {
        label: "Keyboard Shortcuts",
        icon: "i-lucide-keyboard",
        kbds: ["?"],
        onSelect: () => {
          shortcutsOpen.value = true;
        },
      },
    ],
  },
  {
    id: "tags",
    label: "Tags",
    items: tags.value.map((t) => ({
      label: t.name,
      suffix: `${t.starCount} stars`,
      icon: "i-lucide-tag",
      onSelect: () => store.selectView({ type: "tag", tagId: t.id }),
    })),
  },
  {
    id: "predicates",
    label: "Smart Filters",
    items: predicates.value.map((p) => ({
      label: p.name,
      description: p.description ?? undefined,
      icon: p.icon || "i-lucide-sparkles",
      onSelect: () => store.selectView({ type: "predicate", predicateId: p.id }),
    })),
  },
  {
    id: "stars",
    label: commandSearchTerm.value.trim()
      ? `Repositories matching "${commandSearchTerm.value.trim()}"`
      : `Starred Repositories (${stars.value.length.toLocaleString()})`,
    ignoreFilter: true,
    items: commandMatchingStars.value.map((s) => ({
      label: s.fullName,
      description: s.description ?? undefined,
      suffix: s.language ?? undefined,
      avatar: { src: s.owner.avatar, alt: s.owner.username },
      onSelect: () => {
        store.selectRepo(s.id);
      },
    })),
  },
]);

// Handlers
async function handleTagSubmit(payload: {
  id?: string;
  name: string;
  color: string;
  description: string | null;
}) {
  if (payload.id) {
    await updateTagMutation.mutateAsync({
      id: payload.id,
      name: payload.name,
      color: payload.color,
      description: payload.description,
    });
  } else {
    await createTagMutation.mutateAsync({
      name: payload.name,
      color: payload.color,
      description: payload.description,
    });
  }
  tagModalOpen.value = false;
}

async function handleDeleteTag(tagId: string) {
  await deleteTagMutation.mutateAsync(tagId);
  if (activeView.value.type === "tag" && activeView.value.tagId === tagId) {
    store.selectView({ type: "all" });
  }
}

async function handlePredicateSubmit(payload: {
  id?: string;
  name: string;
  description: string | null;
  icon: string;
  matchMode: "all" | "any";
  rules: PredicateRule[];
  autoTagId: string | null;
}) {
  if (payload.id) {
    await updatePredicateMutation.mutateAsync({
      id: payload.id,
      name: payload.name,
      description: payload.description,
      icon: payload.icon,
      matchMode: payload.matchMode,
      rules: payload.rules,
      autoTagId: payload.autoTagId,
    });
  } else {
    const created = await createPredicateMutation.mutateAsync({
      name: payload.name,
      description: payload.description,
      icon: payload.icon,
      matchMode: payload.matchMode,
      rules: payload.rules,
      autoTagId: payload.autoTagId,
    });
    store.selectView({ type: "predicate", predicateId: created.id });
  }
  predicateModalOpen.value = false;
}

async function handleDeletePredicate(predicateId: string) {
  await deletePredicateMutation.mutateAsync(predicateId);
  if (activeView.value.type === "predicate" && activeView.value.predicateId === predicateId) {
    store.selectView({ type: "all" });
  }
}

async function handleApplyAutoTopics(topics: string[]) {
  await autoTagTopicsMutation.mutateAsync(topics);
  autoTopicsOpen.value = false;
}

async function handleCreateAndAttachTag(payload: { repoId: string; name: string }) {
  const existing = tags.value.find(
    (t) => t.name.toLowerCase() === payload.name.trim().toLowerCase(),
  );
  const tagToAttach =
    existing ?? (await createTagMutation.mutateAsync({ name: payload.name.trim() }));

  await updateStarTagsMutation.mutateAsync({
    repoId: payload.repoId,
    addTagId: tagToAttach.id,
  });
}

async function handleDropRepoOnTag(payload: { repoId: string; tagId: string }) {
  const repo = stars.value.find((s) => s.id === payload.repoId);
  const targetTag = tags.value.find((t) => t.id === payload.tagId);
  if (!repo || !targetTag) return;

  if (repo.tags.some((t) => t.id === targetTag.id)) {
    toast.add({
      title: `Already tagged "${targetTag.name}"`,
      color: "neutral",
    });
    return;
  }

  await updateStarTagsMutation.mutateAsync({
    repoId: payload.repoId,
    addTagId: payload.tagId,
  });
  toast.add({
    title: `Tagged ${repo.name}`,
    description: `Added to "${targetTag.name}".`,
    color: "success",
    icon: "i-lucide-tag",
  });
}

async function handleUnstar(repoId: string) {
  await unstarRepoMutation.mutateAsync(repoId);
  if (selectedRepoId.value === repoId) {
    selectedRepoId.value = null;
  }
}

async function handleImportData(payload: AstralExportPayload | Record<string, unknown>) {
  await importBackupMutation.mutateAsync(payload);
  importExportOpen.value = false;
}

function stepSelection(delta: number) {
  const list = filteredStars.value;
  if (!list.length) return;
  const currentIdx = list.findIndex((s) => s.id === selectedRepoId.value);
  const nextIdx =
    currentIdx === -1
      ? 0
      : Math.min(list.length - 1, Math.max(0, currentIdx + delta));
  const next = list[nextIdx];
  if (next) {
    selectedRepoId.value = next.id;
    rowVirtualizer.value.scrollToIndex(nextIdx, { align: "auto" });
  }
}

function focusSearchInput() {
  const input = searchInputContainerRef.value?.querySelector("input");
  input?.focus();
}

// Keyboard Shortcuts (powered by Nuxt UI defineShortcuts)
defineShortcuts({
  "/": () => focusSearchInput(),
  j: () => stepSelection(1),
  k: () => stepSelection(-1),
  r: () => {
    if (selectedStar.value) activeDetailTab.value = "readme";
  },
  l: () => {
    if (selectedStar.value) activeDetailTab.value = "releases";
  },
  a: () => {
    askAiOpen.value = true;
  },
  t: () => {
    if (selectedStar.value) detailPanelRef.value?.focusTagInput();
  },
  o: () => {
    if (selectedStar.value && import.meta.client) {
      window.open(selectedStar.value.url, "_blank", "noopener,noreferrer");
    }
  },
  s: () => {
    if (!isSyncing.value) triggerSync("quick");
  },
  escape: () => {
    if (bulkSelectedIds.value.length > 0) {
      store.clearBulkSelection();
    }
  },
  "?": () => {
    shortcutsOpen.value = !shortcutsOpen.value;
  },
});

const realtimeLabel = computed(() => {
  if (connectionStatus.value === "connected") return "NeonDB Realtime Connected";
  if (connectionStatus.value === "connecting") return "Connecting to NeonDB Realtime...";
  return "Realtime disconnected (reconnecting)";
});

const realtimeDotClass = computed(() => {
  if (connectionStatus.value === "connected") return "bg-emerald-500";
  if (connectionStatus.value === "connecting") return "bg-amber-400 animate-pulse";
  return "bg-rose-500";
});

function handleSelectView(view: ActiveView) {
  store.selectView(view);
}

function handleToggleBulkCheck(payload: { repoId: string; shiftKey: boolean }) {
  store.toggleBulkSelect(payload.repoId, filteredStarIds.value, payload.shiftKey);
}
</script>

<template>
  <UDashboardGroup storage="local" storage-key="astrox-dashboard">
    <!-- Pane 1: Navigation, Views, Smart Filters, Tags, Languages -->
    <UDashboardSidebar
      id="astrox-sidebar"
      collapsible
      resizable
      :min-size="14"
      :default-size="18"
      :max-size="28"
      :ui="{ footer: 'border-t border-default' }"
    >
      <template #header="{ collapsed }">
        <div class="flex items-center justify-between w-full min-w-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <Logo class="h-5 w-auto shrink-0 text-primary" />
            <span
              v-if="!collapsed"
              class="font-nasa text-base tracking-wider uppercase text-highlighted truncate"
            >
              Astrox
            </span>
          </div>

          <UTooltip v-if="!collapsed" :text="realtimeLabel">
            <span class="inline-flex items-center gap-1.5 text-[11px] text-muted px-1.5 py-0.5 rounded-full bg-elevated border border-default">
              <span class="size-1.5 rounded-full" :class="realtimeDotClass" />
              Live
            </span>
          </UTooltip>
        </div>
      </template>

      <template #default="{ collapsed }">
        <UDashboardSearchButton :collapsed="collapsed" />

        <DashboardSidebarContent
          :stars="stars"
          :tags="tags"
          :predicates="predicates"
          :active-view="activeView"
          :tag-sort-by="tagSortBy"
          :collapsed="collapsed"
          @select-view="handleSelectView"
          @update-tag-sort="(sort) => (tagSortBy = sort)"
          @create-tag="store.openCreateTag"
          @open-auto-topics="autoTopicsOpen = true"
          @edit-tag="store.openEditTag"
          @delete-tag="handleDeleteTag"
          @reorder-tags="(tagIds) => reorderTagsMutation.mutate(tagIds)"
          @drop-repo-on-tag="handleDropRepoOnTag"
          @create-predicate="store.openCreatePredicate"
          @edit-predicate="store.openEditPredicate"
          @apply-predicate-auto-tag="(id) => applyPredicateAutoTagMutation.mutate(id)"
          @delete-predicate="handleDeletePredicate"
        />
      </template>

      <template #footer="{ collapsed }">
        <div class="flex items-center gap-1 w-full">
          <UDropdownMenu :items="userMenuItems" class="flex-1 min-w-0">
            <UButton
              :avatar="user?.image ? { src: user.image, alt: user.name } : undefined"
              :icon="user?.image ? undefined : 'i-lucide-user'"
              :label="collapsed ? undefined : (user?.name || 'Account')"
              :trailing-icon="collapsed ? undefined : 'i-lucide-chevrons-up-down'"
              color="neutral"
              variant="ghost"
              block
              :square="collapsed"
              class="justify-start"
            />
          </UDropdownMenu>

          <UTooltip v-if="!collapsed" text="Library Insights">
            <UButton
              icon="i-lucide-bar-chart-3"
              color="neutral"
              variant="ghost"
              size="sm"
              @click="insightsOpen = true"
            />
          </UTooltip>
        </div>
      </template>
    </UDashboardSidebar>

    <!-- Pane 2: Virtualized Starred Repositories List -->
    <UDashboardPanel
      id="stars-list"
      resizable
      :min-size="22"
      :default-size="32"
      :max-size="46"
      :class="selectedStar ? 'hidden lg:flex' : 'flex'"
    >
      <template #header>
        <UDashboardNavbar :title="activeViewTitle">
          <template #leading>
            <UDashboardSidebarCollapse />
          </template>

          <template #trailing>
            <UBadge
              :label="filteredStars.length.toLocaleString()"
              color="neutral"
              variant="subtle"
              size="sm"
            />
          </template>

          <template #right>
            <UTooltip text="Ask My Stars AI (a)">
              <UButton
                icon="i-lucide-bot"
                color="primary"
                variant="ghost"
                size="sm"
                @click="askAiOpen = true"
              />
            </UTooltip>

            <UDropdownMenu :items="sortMenuItems">
              <UTooltip text="Sort repositories">
                <UButton
                  icon="i-lucide-arrow-up-down"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                />
              </UTooltip>
            </UDropdownMenu>

            <UFieldGroup size="sm">
              <UTooltip :text="stars.length > 0 ? 'Quick sync new stars (s)' : 'Sync all stars from GitHub (s)'">
                <UButton
                  icon="i-lucide-refresh-cw"
                  label="Sync"
                  color="primary"
                  variant="soft"
                  :loading="isSyncing"
                  @click="triggerSync()"
                />
              </UTooltip>
              <UDropdownMenu :items="syncMenuItems">
                <UButton
                  icon="i-lucide-chevron-down"
                  color="primary"
                  variant="soft"
                  :disabled="isSyncing"
                />
              </UDropdownMenu>
            </UFieldGroup>
          </template>
        </UDashboardNavbar>

        <!-- Real-Time Sync Progress Strip -->
        <div
          v-if="isSyncing"
          class="px-4 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between gap-2 text-xs text-primary"
        >
          <span class="flex items-center gap-2">
            <UIcon name="i-lucide-loader-circle" class="size-3.5 animate-spin" />
            Syncing GitHub stars to NeonDB...
          </span>
          <span v-if="syncFetched > 0" class="font-mono tabular-nums">
            Page {{ syncPage }} · {{ syncFetched }} fetched
          </span>
        </div>

        <!-- Search & Filter Toolbar -->
        <UDashboardToolbar>
          <template #left>
            <div ref="searchInputContainer" class="flex-1 w-full flex items-center gap-1.5">
              <UInput
                v-model="searchQuery"
                :icon="aiSearchMode ? 'i-lucide-sparkles' : 'i-lucide-search'"
                :loading="aiSearching"
                :placeholder="
                  aiSearchMode
                    ? 'AI semantic search (e.g. vue chart library, pdf parser)...'
                    : 'Search stars, tag:vue, lang:ts, topic:ai, is:untagged...'
                "
                size="sm"
                class="flex-1"
              >
                <template #trailing>
                  <UButton
                    v-if="searchQuery"
                    icon="i-lucide-x"
                    size="xs"
                    color="neutral"
                    variant="link"
                    @click="searchQuery = ''"
                  />
                  <UKbd v-else value="/" size="sm" variant="subtle" />
                </template>
              </UInput>

              <UTooltip
                :text="
                  aiSearchMode
                    ? 'AI Semantic Search ON (click for keyword search)'
                    : 'Toggle AI Semantic Search (pgvector + Gemini)'
                "
              >
                <UButton
                  icon="i-lucide-sparkles"
                  size="sm"
                  :color="aiSearchMode ? 'primary' : 'neutral'"
                  :variant="aiSearchMode ? 'solid' : 'outline'"
                  :label="aiSearchMode ? 'AI' : undefined"
                  @click="toggleAiSearchMode"
                />
              </UTooltip>
            </div>
          </template>
        </UDashboardToolbar>

        <!-- AI Embedding Index Status Strip -->
        <div
          v-if="(aiSearchMode || aiIndexing) && aiStatus"
          class="px-4 py-2 bg-primary/5 border-b border-default flex items-center justify-between gap-2 text-xs"
        >
          <div class="flex items-center gap-2 min-w-0">
            <UIcon
              :name="aiIndexing ? 'i-lucide-loader-circle' : 'i-lucide-sparkles'"
              class="size-3.5 text-primary shrink-0"
              :class="aiIndexing ? 'animate-spin' : ''"
            />
            <span v-if="!aiStatus.configured" class="text-warning truncate">
              Add GEMINI_API_KEY to enable AI search
            </span>
            <span v-else class="text-muted truncate tabular-nums">
              AI Index:
              <strong class="text-highlighted">{{ aiStatus.indexedRepos.toLocaleString() }}</strong>
              / {{ aiStatus.totalRepos.toLocaleString() }}
              <span v-if="aiIndexing"> · embedding batch...</span>
            </span>
          </div>

          <div v-if="aiStatus.configured" class="flex items-center gap-1 shrink-0">
            <UButton
              v-if="aiIndexing"
              label="Pause"
              size="xs"
              color="neutral"
              variant="soft"
              @click="stopIndexing"
            />
            <UButton
              v-else-if="aiStatus.pendingRepos > 0"
              :label="`Index ${aiStatus.pendingRepos.toLocaleString()}`"
              icon="i-lucide-zap"
              size="xs"
              color="primary"
              variant="soft"
              @click="indexAllPending()"
            />
            <UBadge v-else label="Ready" color="success" variant="subtle" size="xs" />
          </div>
        </div>

        <!-- Cleanup View Overlap Detector Strip -->
        <div
          v-if="activeView.type === 'cleanup'"
          class="px-4 py-2 bg-warning/10 border-b border-warning/20 flex items-center justify-between gap-2 text-xs"
        >
          <span class="text-toned flex items-center gap-1.5 truncate">
            <UIcon name="i-lucide-layers" class="size-3.5 text-warning shrink-0" />
            Spot duplicate tools doing the same job
          </span>
          <UButton
            label="Find Overlaps"
            icon="i-lucide-sparkles"
            size="xs"
            color="warning"
            variant="soft"
            @click="duplicatesOpen = true"
          />
        </div>

        <!-- Bulk Action Bar -->
        <div
          v-if="bulkSelectedIds.length > 0"
          class="px-3 py-2 bg-primary/10 border-b border-primary/25 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div class="flex items-center gap-2">
            <UBadge :label="`${bulkSelectedIds.length} selected`" color="primary" size="xs" />
            <UButton
              v-if="bulkSelectedIds.length < Math.min(filteredStarIds.length, 500)"
              :label="`Select ${Math.min(filteredStarIds.length, 500)}`"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="store.selectAllBulk(filteredStarIds.slice(0, 500))"
            />
          </div>

          <div class="flex items-center gap-1">
            <UButton
              label="AI Tag"
              icon="i-lucide-sparkles"
              size="xs"
              color="primary"
              variant="soft"
              @click="aiAutoTagOpen = true"
            />
            <UDropdownMenu :items="bulkAddTagMenuItems">
              <UButton
                label="Add tag"
                icon="i-lucide-tag"
                size="xs"
                color="primary"
                variant="soft"
                :loading="bulkStarsMutation.isLoading.value"
              />
            </UDropdownMenu>

            <UDropdownMenu v-if="tags.length > 0" :items="bulkRemoveTagMenuItems">
              <UButton
                icon="i-lucide-tag"
                label="Remove"
                size="xs"
                color="neutral"
                variant="soft"
                :loading="bulkStarsMutation.isLoading.value"
              />
            </UDropdownMenu>

            <UTooltip text="Unstar selected on GitHub (max 100)">
              <UButton
                icon="i-lucide-star-off"
                size="xs"
                color="error"
                variant="soft"
                :loading="bulkStarsMutation.isLoading.value"
                @click="confirmBulkUnstarOpen = true"
              />
            </UTooltip>

            <UButton
              icon="i-lucide-x"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="store.clearBulkSelection()"
            />
          </div>
        </div>
      </template>

      <template #body>
        <div
          ref="listScroll"
          class="-m-4 sm:-m-6 flex-1 h-[calc(100%+2rem)] sm:h-[calc(100%+3rem)] overflow-y-auto"
        >
          <!-- Initial Loading Skeletons -->
          <div v-if="starsQuery.isPending.value" class="divide-y divide-default">
            <div v-for="i in 8" :key="i" class="p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <USkeleton class="h-4 w-44" />
                <USkeleton class="h-3.5 w-10" />
              </div>
              <USkeleton class="h-3.5 w-full" />
              <div class="flex gap-2">
                <USkeleton class="h-4 w-16" />
                <USkeleton class="h-4 w-14" />
              </div>
            </div>
          </div>

          <!-- Empty: No Stars Synced Yet -->
          <div v-else-if="stars.length === 0" class="p-8">
            <UEmpty
              icon="i-lucide-star"
              title="No stars synced yet"
              description="Pull your starred repositories from GitHub into NeonDB to start tagging, filtering, and exploring."
              :actions="[
                {
                  label: 'Sync GitHub Stars',
                  icon: 'i-lucide-refresh-cw',
                  color: 'primary',
                  loading: isSyncing,
                  onClick: () => triggerSync('full'),
                },
              ]"
            />
          </div>

          <!-- AI Semantic Search Loading Skeletons -->
          <div
            v-else-if="aiSearchMode && aiSearching && searchQuery.trim().length >= 2"
            class="divide-y divide-default"
          >
            <div v-for="i in 5" :key="i" class="p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <USkeleton class="h-4 w-44" />
                <USkeleton class="h-4 w-12" />
              </div>
              <USkeleton class="h-3.5 w-full" />
              <USkeleton class="h-3.5 w-2/3" />
            </div>
          </div>

          <!-- Empty: Filter Returned 0 Matches -->
          <div v-else-if="filteredStars.length === 0" class="p-8">
            <UEmpty
              v-if="aiSearchMode && aiStatus && aiStatus.indexedRepos === 0"
              icon="i-lucide-sparkles"
              title="No repositories indexed yet"
              description="Generate Gemini embeddings for your starred repositories to enable semantic search."
              :actions="[
                {
                  label: 'Index Stars with Gemini',
                  icon: 'i-lucide-zap',
                  color: 'primary',
                  loading: aiIndexing,
                  onClick: () => indexAllPending(),
                },
              ]"
            />
            <UEmpty
              v-else
              icon="i-lucide-search-x"
              title="No matching repositories"
              description="Try adjusting your search query or switching back to All Stars."
              :actions="[
                {
                  label: 'Clear filters',
                  icon: 'i-lucide-rotate-ccw',
                  color: 'neutral',
                  variant: 'outline',
                  onClick: () => {
                    aiSearchMode = false;
                    store.clearFilters();
                  },
                },
              ]"
            />
          </div>

          <!-- Virtualized Starred Repositories List -->
          <div
            v-else
            role="list"
            class="relative w-full"
            :style="{ height: `${totalVirtualHeight}px` }"
          >
            <div
              v-for="virtualRow in virtualRows"
              :key="String(virtualRow.key)"
              :ref="measureVirtualRow"
              :data-index="virtualRow.index"
              class="absolute top-0 left-0 w-full"
              :style="{ transform: `translateY(${virtualRow.start}px)` }"
            >
              <DashboardStarListItem
                v-if="filteredStars[virtualRow.index]"
                :star="filteredStars[virtualRow.index]!"
                :selected="selectedRepoId === filteredStars[virtualRow.index]!.id"
                :checked="bulkSelectedSet.has(filteredStars[virtualRow.index]!.id)"
                :selection-mode="bulkSelectedIds.length > 0"
                :ai-score="
                  aiSearchMode && searchQuery.trim().length >= 2
                    ? (aiSearchScores.get(filteredStars[virtualRow.index]!.id) ?? null)
                    : null
                "
                @select="store.selectRepo"
                @select-tag="(tagId) => store.selectView({ type: 'tag', tagId })"
                @toggle-check="handleToggleBulkCheck"
              />
            </div>
          </div>
        </div>
      </template>
    </UDashboardPanel>

    <!-- Pane 3: Selected Repository README & Releases -->
    <DashboardStarDetailPanel
      ref="detailPanel"
      v-model:active-tab="activeDetailTab"
      :star="selectedStar"
      :all-tags="tags"
      :updating-tags="updateStarTagsMutation.isLoading.value"
      :unstarring="unstarRepoMutation.isLoading.value"
      :class="selectedStar ? 'flex' : 'hidden lg:flex'"
      @add-tag="(payload) => updateStarTagsMutation.mutate({ repoId: payload.repoId, addTagId: payload.tagId })"
      @remove-tag="(payload) => updateStarTagsMutation.mutate({ repoId: payload.repoId, removeTagId: payload.tagId })"
      @create-and-attach-tag="handleCreateAndAttachTag"
      @select-tag="(tagId) => store.selectView({ type: 'tag', tagId })"
      @select-topic="(topic) => { searchQuery = `topic:${topic}` }"
      @select-repo="(repoId) => store.selectRepo(repoId)"
      @unstar="handleUnstar"
      @close-mobile="selectedRepoId = null"
    />

    <!-- Global Command Palette (⌘K) searching all stars -->
    <UDashboardSearch
      v-model:search-term="commandSearchTerm"
      :groups="searchGroups"
      placeholder="Search all stars, tags, smart filters, or actions..."
    />

    <!-- Modals -->
    <DashboardTagModal
      v-model:open="tagModalOpen"
      :tag="editingTag"
      :submitting="createTagMutation.isLoading.value || updateTagMutation.isLoading.value"
      @submit="handleTagSubmit"
    />

    <DashboardPredicateModal
      v-model:open="predicateModalOpen"
      :predicate="editingPredicate"
      :stars="stars"
      :tags="tags"
      :submitting="createPredicateMutation.isLoading.value || updatePredicateMutation.isLoading.value"
      @submit="handlePredicateSubmit"
    />

    <DashboardAutoTagTopicsModal
      v-model:open="autoTopicsOpen"
      :stars="stars"
      :existing-tags="tags"
      :submitting="autoTagTopicsMutation.isLoading.value"
      @apply="handleApplyAutoTopics"
    />

    <DashboardInsightsModal
      v-model:open="insightsOpen"
      :stars="stars"
      :tags="tags"
      @select-language="(language) => store.selectView({ type: 'language', language })"
      @select-cleanup="store.selectView({ type: 'cleanup' })"
      @open-auto-topics="autoTopicsOpen = true"
    />

    <DashboardImportExportModal
      v-model:open="importExportOpen"
      :stars="stars"
      :filtered-stars="filteredStars"
      :tags="tags"
      :active-view-title="activeViewTitle"
      :importing="importBackupMutation.isLoading.value"
      @import-data="handleImportData"
    />

    <DashboardShortcutsModal v-model:open="shortcutsOpen" />

    <DashboardAskStarsModal
      v-model:open="askAiOpen"
      :ai-status="aiStatus"
      :indexing="aiIndexing"
      @select-repo="(repoId) => store.selectRepo(repoId)"
      @start-index="indexAllPending()"
      @stop-index="stopIndexing()"
    />

    <DashboardDuplicatesModal
      v-model:open="duplicatesOpen"
      :ai-status="aiStatus"
      :indexing="aiIndexing"
      :unstarring="unstarRepoMutation.isLoading.value"
      @select-repo="(repoId) => store.selectRepo(repoId)"
      @unstar="handleUnstar"
      @start-index="indexAllPending()"
      @stop-index="stopIndexing()"
    />

    <DashboardAiAutoTagModal
      v-model:open="aiAutoTagOpen"
      :existing-tags="tags"
      :selected-repo-ids="bulkSelectedIds"
      @applied="() => { starsQuery.refetch(); tagsQuery.refetch(); }"
    />

    <!-- Confirm Bulk Unstar Modal -->
    <UModal
      v-model:open="confirmBulkUnstarOpen"
      :title="`Unstar ${Math.min(bulkSelectedIds.length, 100)} repositories?`"
      description="This will remove the selected repositories from your GitHub stars and delete their local tag links."
    >
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="confirmBulkUnstarOpen = false"
          />
          <UButton
            label="Unstar on GitHub"
            icon="i-lucide-star-off"
            color="error"
            :loading="bulkStarsMutation.isLoading.value"
            @click="handleConfirmBulkUnstar"
          />
        </div>
      </template>
    </UModal>
  </UDashboardGroup>
</template>
