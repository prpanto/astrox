<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui";
import type {
  ActiveView,
  PredicateFilter,
  StarredRepo,
  TagItem,
  TagSortOption,
} from "~~/shared/types/astral";
import { getLanguageColor } from "~~/shared/utils/languages";
import { evaluatePredicate } from "~~/shared/utils/predicates";

const {
  stars,
  tags,
  predicates,
  activeView,
  tagSortBy,
  collapsed = false,
} = defineProps<{
  stars: StarredRepo[];
  tags: TagItem[];
  predicates: PredicateFilter[];
  activeView: ActiveView;
  tagSortBy: TagSortOption;
  collapsed?: boolean;
}>();

const emit = defineEmits<{
  selectView: [view: ActiveView];
  updateTagSort: [sort: TagSortOption];
  createTag: [];
  openAutoTopics: [];
  editTag: [tag: TagItem];
  deleteTag: [tagId: string];
  reorderTags: [tagIds: string[]];
  dropRepoOnTag: [payload: { repoId: string; tagId: string }];
  createPredicate: [];
  editPredicate: [predicate: PredicateFilter];
  applyPredicateAutoTag: [predicateId: string];
  deletePredicate: [predicateId: string];
}>();

const dragOverTagId = shallowRef<string | null>(null);
const languagesExpanded = shallowRef(true);

const counts = computed(() => {
  let untagged = 0;
  let archived = 0;
  let cleanup = 0;
  const twoYearsAgo = Date.now() - 1000 * 60 * 60 * 24 * 365 * 2;
  const langMap = new Map<string, number>();

  for (const s of stars) {
    if (s.tags.length === 0) untagged++;
    if (s.archived) {
      archived++;
      cleanup++;
    } else if (s.repositoryPushedAt && new Date(s.repositoryPushedAt).getTime() < twoYearsAgo) {
      cleanup++;
    }
    if (s.language) {
      langMap.set(s.language, (langMap.get(s.language) ?? 0) + 1);
    }
  }

  const languages = [...langMap.entries()]
    .map(([name, count]) => ({
      name,
      count,
      color: getLanguageColor(name),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    all: stars.length,
    untagged,
    archived,
    cleanup,
    languages,
  };
});

const sortedTags = computed(() => {
  const list = [...tags];
  if (tagSortBy === "name_asc") {
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }
  if (tagSortBy === "count_desc") {
    return list.sort((a, b) => b.starCount - a.starCount || a.name.localeCompare(b.name));
  }
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
});

const predicateCounts = computed(() => {
  const map = new Map<string, number>();
  for (const pred of predicates) {
    let matched = 0;
    for (const s of stars) {
      if (evaluatePredicate(s, pred)) matched++;
    }
    map.set(pred.id, matched);
  }
  return map;
});

function isViewActive(view: ActiveView): boolean {
  if (activeView.type !== view.type) return false;
  if (view.type === "tag" && activeView.type === "tag") return activeView.tagId === view.tagId;
  if (view.type === "language" && activeView.type === "language") {
    return activeView.language === view.language;
  }
  if (view.type === "predicate" && activeView.type === "predicate") {
    return activeView.predicateId === view.predicateId;
  }
  return true;
}

function handleTagDragOver(event: DragEvent, tagId: string) {
  if (!event.dataTransfer?.types.includes("text/astrox-repo-id")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  dragOverTagId.value = tagId;
}

function handleTagDrop(event: DragEvent, tagId: string) {
  event.preventDefault();
  dragOverTagId.value = null;
  const repoId = event.dataTransfer?.getData("text/astrox-repo-id");
  if (repoId) {
    emit("dropRepoOnTag", { repoId, tagId });
  }
}

function moveTag(index: number, direction: -1 | 1) {
  const list = [...sortedTags.value];
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= list.length) return;
  const [moved] = list.splice(index, 1);
  if (!moved) return;
  list.splice(targetIndex, 0, moved);
  emit("reorderTags", list.map((t) => t.id));
}

function getTagMenuItems(tag: TagItem, index: number): DropdownMenuItem[][] {
  const actions: DropdownMenuItem[] = [
    {
      label: "Edit tag",
      icon: "i-lucide-pencil",
      onSelect: () => emit("editTag", tag),
    },
  ];

  if (tagSortBy === "custom") {
    if (index > 0) {
      actions.push({
        label: "Move up",
        icon: "i-lucide-arrow-up",
        onSelect: () => moveTag(index, -1),
      });
    }
    if (index < sortedTags.value.length - 1) {
      actions.push({
        label: "Move down",
        icon: "i-lucide-arrow-down",
        onSelect: () => moveTag(index, 1),
      });
    }
  }

  return [
    actions,
    [
      {
        label: "Delete tag",
        icon: "i-lucide-trash-2",
        color: "error",
        onSelect: () => emit("deleteTag", tag.id),
      },
    ],
  ];
}

function getPredicateMenuItems(predicate: PredicateFilter): DropdownMenuItem[][] {
  const primary: DropdownMenuItem[] = [
    {
      label: "Edit filter",
      icon: "i-lucide-pencil",
      onSelect: () => emit("editPredicate", predicate),
    },
  ];

  if (predicate.autoTagId) {
    primary.push({
      label: "Apply auto-tag now",
      icon: "i-lucide-wand-sparkles",
      onSelect: () => emit("applyPredicateAutoTag", predicate.id),
    });
  }

  return [
    primary,
    [
      {
        label: "Delete filter",
        icon: "i-lucide-trash-2",
        color: "error",
        onSelect: () => emit("deletePredicate", predicate.id),
      },
    ],
  ];
}

const tagSortMenuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: "Custom order",
      icon: tagSortBy === "custom" ? "i-lucide-check" : "i-lucide-grip-vertical",
      onSelect: () => emit("updateTagSort", "custom"),
    },
    {
      label: "Name (A–Z)",
      icon: tagSortBy === "name_asc" ? "i-lucide-check" : "i-lucide-arrow-down-a-z",
      onSelect: () => emit("updateTagSort", "name_asc"),
    },
    {
      label: "Most stars",
      icon: tagSortBy === "count_desc" ? "i-lucide-check" : "i-lucide-hash",
      onSelect: () => emit("updateTagSort", "count_desc"),
    },
  ],
]);

const primaryViews = computed(() => [
  {
    label: "All Stars",
    icon: "i-lucide-star",
    count: counts.value.all,
    view: { type: "all" } as ActiveView,
  },
  {
    label: "Untagged",
    icon: "i-lucide-inbox",
    count: counts.value.untagged,
    view: { type: "untagged" } as ActiveView,
  },
  {
    label: "Archived",
    icon: "i-lucide-archive",
    count: counts.value.archived,
    view: { type: "archived" } as ActiveView,
  },
  {
    label: "Needs Cleanup",
    icon: "i-lucide-broom",
    count: counts.value.cleanup,
    view: { type: "cleanup" } as ActiveView,
  },
]);
</script>

<template>
  <div class="flex flex-col gap-5 py-1">
    <!-- Primary Views -->
    <nav aria-label="Star views" class="flex flex-col gap-0.5">
      <button
        v-for="item in primaryViews"
        :key="item.label"
        type="button"
        class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-sm transition-colors"
        :class="
          isViewActive(item.view)
            ? 'bg-primary/15 text-primary font-medium'
            : 'text-toned hover:bg-elevated hover:text-highlighted'
        "
        :title="collapsed ? `${item.label} (${item.count})` : undefined"
        @click="emit('selectView', item.view)"
      >
        <span class="flex items-center gap-2.5 min-w-0">
          <UIcon
            :name="item.icon === 'i-lucide-broom' ? 'i-lucide-trash-2' : item.icon"
            class="size-4 shrink-0"
          />
          <span v-if="!collapsed" class="truncate">{{ item.label }}</span>
        </span>
        <span
          v-if="!collapsed"
          class="text-xs tabular-nums"
          :class="isViewActive(item.view) ? 'text-primary' : 'text-muted'"
        >
          {{ item.count }}
        </span>
      </button>
    </nav>

    <!-- Smart Filters (Predicates) -->
    <section v-if="!collapsed" class="flex flex-col gap-1">
      <div class="flex items-center justify-between px-2.5">
        <span class="text-xs font-medium text-muted">Smart Filters</span>
        <UTooltip text="New smart filter">
          <UButton
            icon="i-lucide-plus"
            size="xs"
            color="neutral"
            variant="ghost"
            @click="emit('createPredicate')"
          />
        </UTooltip>
      </div>

      <div v-if="predicates.length" class="flex flex-col gap-0.5">
        <div
          v-for="pred in predicates"
          :key="pred.id"
          class="group flex items-center gap-1 rounded-md transition-colors"
          :class="
            isViewActive({ type: 'predicate', predicateId: pred.id })
              ? 'bg-primary/15 text-primary'
              : 'text-toned hover:bg-elevated hover:text-highlighted'
          "
        >
          <button
            type="button"
            class="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm text-left"
            @click="emit('selectView', { type: 'predicate', predicateId: pred.id })"
          >
            <span class="flex items-center gap-2 min-w-0">
              <UIcon :name="pred.icon || 'i-lucide-sparkles'" class="size-3.5 shrink-0" />
              <span class="truncate">{{ pred.name }}</span>
              <UIcon
                v-if="pred.autoTagId"
                name="i-lucide-wand-sparkles"
                class="size-3 text-primary shrink-0"
                title="Auto-tags matching repos"
              />
            </span>
            <span class="text-xs tabular-nums text-muted">
              {{ predicateCounts.get(pred.id) ?? 0 }}
            </span>
          </button>

          <UDropdownMenu :items="getPredicateMenuItems(pred)">
            <UButton
              icon="i-lucide-ellipsis"
              size="xs"
              color="neutral"
              variant="ghost"
              class="opacity-0 group-hover:opacity-100 focus:opacity-100 mr-1"
            />
          </UDropdownMenu>
        </div>
      </div>

      <button
        v-else
        type="button"
        class="mx-2.5 px-2.5 py-2 rounded-md border border-dashed border-default text-xs text-muted hover:text-highlighted hover:border-accented transition-colors text-left flex items-center gap-2"
        @click="emit('createPredicate')"
      >
        <UIcon name="i-lucide-sparkles" class="size-3.5 text-primary shrink-0" />
        Create a rule-based filter
      </button>
    </section>

    <!-- Tags (with Drag & Drop targets + Auto-Tag from Topics) -->
    <section v-if="!collapsed" class="flex flex-col gap-1">
      <div class="flex items-center justify-between px-2.5">
        <span class="text-xs font-medium text-muted">Tags</span>
        <div class="flex items-center gap-0.5">
          <UTooltip text="Auto-tag from GitHub topics">
            <UButton
              icon="i-lucide-wand-sparkles"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="emit('openAutoTopics')"
            />
          </UTooltip>
          <UDropdownMenu :items="tagSortMenuItems">
            <UTooltip text="Sort tags">
              <UButton
                icon="i-lucide-arrow-up-down"
                size="xs"
                color="neutral"
                variant="ghost"
              />
            </UTooltip>
          </UDropdownMenu>
          <UTooltip text="New tag">
            <UButton
              icon="i-lucide-plus"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="emit('createTag')"
            />
          </UTooltip>
        </div>
      </div>

      <div v-if="sortedTags.length" class="flex flex-col gap-0.5">
        <div
          v-for="(tag, index) in sortedTags"
          :key="tag.id"
          class="group flex items-center gap-1 rounded-md transition-all"
          :class="[
            isViewActive({ type: 'tag', tagId: tag.id })
              ? 'bg-primary/15 text-primary font-medium'
              : 'text-toned hover:bg-elevated hover:text-highlighted',
            dragOverTagId === tag.id ? 'ring-2 ring-primary bg-primary/20' : '',
          ]"
          @dragover="handleTagDragOver($event, tag.id)"
          @dragleave="dragOverTagId = null"
          @drop="handleTagDrop($event, tag.id)"
        >
          <button
            type="button"
            class="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm text-left"
            @click="emit('selectView', { type: 'tag', tagId: tag.id })"
          >
            <span class="flex items-center gap-2 min-w-0">
              <span
                class="size-2 rounded-full shrink-0"
                :style="{ backgroundColor: tag.color }"
              />
              <span class="truncate">{{ tag.name }}</span>
            </span>
            <span class="text-xs tabular-nums text-muted">{{ tag.starCount }}</span>
          </button>

          <UDropdownMenu :items="getTagMenuItems(tag, index)">
            <UButton
              icon="i-lucide-ellipsis"
              size="xs"
              color="neutral"
              variant="ghost"
              class="opacity-0 group-hover:opacity-100 focus:opacity-100 mr-1"
            />
          </UDropdownMenu>
        </div>
      </div>

      <div v-else class="mx-2.5 flex flex-col gap-1.5">
        <button
          type="button"
          class="px-2.5 py-2 rounded-md border border-dashed border-default text-xs text-muted hover:text-highlighted hover:border-accented transition-colors text-left flex items-center gap-2"
          @click="emit('createTag')"
        >
          <UIcon name="i-lucide-tag" class="size-3.5 text-primary shrink-0" />
          Add your first tag
        </button>
        <button
          v-if="stars.length > 0"
          type="button"
          class="px-2.5 py-2 rounded-md border border-dashed border-primary/40 bg-primary/5 text-xs text-primary hover:bg-primary/10 transition-colors text-left flex items-center gap-2"
          @click="emit('openAutoTopics')"
        >
          <UIcon name="i-lucide-wand-sparkles" class="size-3.5 shrink-0" />
          Auto-tag from GitHub topics
        </button>
      </div>
    </section>

    <!-- Languages -->
    <section v-if="!collapsed && counts.languages.length" class="flex flex-col gap-1">
      <button
        type="button"
        class="flex items-center justify-between px-2.5 text-xs font-medium text-muted hover:text-highlighted transition-colors"
        @click="languagesExpanded = !languagesExpanded"
      >
        <span>Languages</span>
        <UIcon
          :name="languagesExpanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
          class="size-3.5"
        />
      </button>

      <div v-if="languagesExpanded" class="flex flex-col gap-0.5">
        <button
          v-for="lang in counts.languages"
          :key="lang.name"
          type="button"
          class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-sm transition-colors"
          :class="
            isViewActive({ type: 'language', language: lang.name })
              ? 'bg-primary/15 text-primary font-medium'
              : 'text-toned hover:bg-elevated hover:text-highlighted'
          "
          @click="emit('selectView', { type: 'language', language: lang.name })"
        >
          <span class="flex items-center gap-2 min-w-0">
            <span
              class="size-2 rounded-full shrink-0"
              :style="{ backgroundColor: lang.color }"
            />
            <span class="truncate">{{ lang.name }}</span>
          </span>
          <span class="text-xs tabular-nums text-muted">{{ lang.count }}</span>
        </button>
      </div>
    </section>
  </div>
</template>
