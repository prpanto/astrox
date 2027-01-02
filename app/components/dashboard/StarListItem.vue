<script setup lang="ts">
import type { StarredRepo } from "~~/shared/types/astral";
import { getLanguageColor } from "~~/shared/utils/languages";

const {
  star,
  selected = false,
  checked = false,
  selectionMode = false,
  aiScore = null,
} = defineProps<{
  star: StarredRepo;
  selected?: boolean;
  checked?: boolean;
  selectionMode?: boolean;
  aiScore?: number | null;
}>();

const emit = defineEmits<{
  select: [repoId: string];
  selectTag: [tagId: string];
  toggleCheck: [payload: { repoId: string; shiftKey: boolean }];
}>();

const languageColor = computed(() => getLanguageColor(star.language));

const formattedStars = computed(() => {
  if (star.stars >= 1000) {
    return `${(star.stars / 1000).toFixed(star.stars >= 10_000 ? 0 : 1)}k`;
  }
  return String(star.stars);
});

const isStale = computed(() => {
  if (star.archived || !star.repositoryPushedAt) return false;
  const twoYearsMs = 1000 * 60 * 60 * 24 * 365 * 2;
  return Date.now() - new Date(star.repositoryPushedAt).getTime() > twoYearsMs;
});

function handleDragStart(event: DragEvent) {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData("text/astrox-repo-id", star.id);
  event.dataTransfer.setData("text/plain", star.fullName);
  event.dataTransfer.effectAllowed = "copy";
}

function handleCheckboxClick(event: MouseEvent) {
  event.stopPropagation();
  emit("toggleCheck", { repoId: star.id, shiftKey: event.shiftKey });
}
</script>

<template>
  <div
    role="listitem"
    draggable="true"
    tabindex="0"
    class="group w-full text-left px-4 py-3.5 border-b border-default transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
    :class="[
      selected ? 'bg-primary/10 border-l-2 border-l-primary' : 'hover:bg-elevated/60',
      checked ? 'bg-primary/5' : '',
    ]"
    @click="emit('select', star.id)"
    @keydown.enter.prevent="emit('select', star.id)"
    @dragstart="handleDragStart"
  >
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0 flex items-center gap-2">
        <button
          type="button"
          class="size-4 rounded border flex items-center justify-center shrink-0 transition-opacity"
          :class="[
            checked
              ? 'bg-primary border-primary text-inverted opacity-100'
              : selectionMode
                ? 'border-accented bg-default opacity-100 hover:border-primary'
                : 'border-accented bg-default opacity-0 group-hover:opacity-100 focus:opacity-100 hover:border-primary',
          ]"
          :aria-label="checked ? `Deselect ${star.fullName}` : `Select ${star.fullName}`"
          @click="handleCheckboxClick"
        >
          <UIcon v-if="checked" name="i-lucide-check" class="size-3" />
        </button>

        <UAvatar
          :src="star.owner.avatar"
          :alt="star.owner.username"
          size="2xs"
          class="shrink-0"
        />
        <p class="text-sm font-medium truncate text-highlighted">
          <span class="text-muted font-normal">{{ star.owner.username }}/</span>{{ star.name }}
        </p>
      </div>

      <div class="flex items-center gap-2 shrink-0 text-xs text-muted">
        <UBadge
          v-if="aiScore !== null && aiScore !== undefined"
          :label="`${Math.round(aiScore * 100)}%`"
          color="primary"
          variant="soft"
          size="xs"
          icon="i-lucide-sparkles"
        />
        <span class="inline-flex items-center gap-1 tabular-nums">
          <UIcon name="i-lucide-star" class="size-3 text-amber-400/90" />
          {{ formattedStars }}
        </span>
      </div>
    </div>

    <p
      v-if="star.description"
      class="mt-1.5 text-xs text-muted line-clamp-2 leading-relaxed"
    >
      {{ star.description }}
    </p>

    <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
      <span
        v-if="star.language"
        class="inline-flex items-center gap-1.5 text-[11px] text-toned mr-1"
      >
        <span
          class="size-2 rounded-full shrink-0"
          :style="{ backgroundColor: languageColor }"
        />
        {{ star.language }}
      </span>

      <UBadge
        v-if="star.archived"
        label="Archived"
        color="warning"
        variant="subtle"
        size="xs"
      />
      <UBadge
        v-else-if="isStale"
        label="Stale 2y+"
        color="neutral"
        variant="subtle"
        size="xs"
      />

      <button
        v-for="tag in star.tags"
        :key="tag.id"
        type="button"
        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium bg-elevated border border-default hover:border-accented text-toned transition-colors"
        @click.stop="emit('selectTag', tag.id)"
      >
        <span
          class="size-1.5 rounded-full shrink-0"
          :style="{ backgroundColor: tag.color }"
        />
        {{ tag.name }}
      </button>
    </div>
  </div>
</template>
