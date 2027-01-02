import { defineStore } from "pinia";
import type {
  ActiveView,
  PredicateFilter,
  StarSortOption,
  TagItem,
  TagSortOption,
} from "~~/shared/types/astral";

export const useDashboardStore = defineStore("dashboard", () => {
  const activeView = ref<ActiveView>({ type: "all" });
  const searchQuery = shallowRef("");
  const sortBy = shallowRef<StarSortOption>("starred_desc");
  const tagSortBy = shallowRef<TagSortOption>("custom");
  const selectedRepoId = shallowRef<string | null>(null);
  const activeDetailTab = shallowRef<"readme" | "releases">("readme");

  // Bulk selection state
  const bulkSelectedIds = ref<string[]>([]);
  const lastBulkAnchorId = shallowRef<string | null>(null);

  // Modal states
  const tagModalOpen = shallowRef(false);
  const editingTag = ref<TagItem | null>(null);

  const predicateModalOpen = shallowRef(false);
  const editingPredicate = ref<PredicateFilter | null>(null);

  const importExportOpen = shallowRef(false);
  const shortcutsOpen = shallowRef(false);
  const autoTopicsOpen = shallowRef(false);
  const insightsOpen = shallowRef(false);
  const askAiOpen = shallowRef(false);
  const duplicatesOpen = shallowRef(false);
  const aiAutoTagOpen = shallowRef(false);

  function selectView(view: ActiveView) {
    activeView.value = view;
    clearBulkSelection();
  }

  function clearFilters() {
    activeView.value = { type: "all" };
    searchQuery.value = "";
    clearBulkSelection();
  }

  function selectRepo(repoId: string | null) {
    selectedRepoId.value = repoId;
  }

  function toggleBulkSelect(repoId: string, orderedIds: string[], shiftKey = false) {
    const next = new Set(bulkSelectedIds.value);

    if (shiftKey && lastBulkAnchorId.value) {
      const startIdx = orderedIds.indexOf(lastBulkAnchorId.value);
      const endIdx = orderedIds.indexOf(repoId);
      if (startIdx !== -1 && endIdx !== -1) {
        const [from, to] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        for (let i = from; i <= to; i++) {
          const id = orderedIds[i];
          if (id) next.add(id);
        }
        bulkSelectedIds.value = [...next];
        return;
      }
    }

    if (next.has(repoId)) {
      next.delete(repoId);
    } else {
      next.add(repoId);
    }
    lastBulkAnchorId.value = repoId;
    bulkSelectedIds.value = [...next];
  }

  function selectAllBulk(ids: string[]) {
    bulkSelectedIds.value = [...new Set(ids)];
  }

  function clearBulkSelection() {
    bulkSelectedIds.value = [];
    lastBulkAnchorId.value = null;
  }

  function openCreateTag() {
    editingTag.value = null;
    tagModalOpen.value = true;
  }

  function openEditTag(tag: TagItem) {
    editingTag.value = tag;
    tagModalOpen.value = true;
  }

  function openCreatePredicate() {
    editingPredicate.value = null;
    predicateModalOpen.value = true;
  }

  function openEditPredicate(predicate: PredicateFilter) {
    editingPredicate.value = predicate;
    predicateModalOpen.value = true;
  }

  return {
    activeView,
    searchQuery,
    sortBy,
    tagSortBy,
    selectedRepoId,
    activeDetailTab,
    bulkSelectedIds,
    lastBulkAnchorId,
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
    selectView,
    clearFilters,
    selectRepo,
    toggleBulkSelect,
    selectAllBulk,
    clearBulkSelection,
    openCreateTag,
    openEditTag,
    openCreatePredicate,
    openEditPredicate,
  };
});
