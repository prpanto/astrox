<script setup lang="ts">
import type { StarredRepo, TagItem } from "~~/shared/types/astral";
import { getLanguageColor } from "~~/shared/utils/languages";

const open = defineModel<boolean>("open", { default: false });

const { stars, tags } = defineProps<{
  stars: StarredRepo[];
  tags: TagItem[];
}>();

const emit = defineEmits<{
  selectLanguage: [language: string];
  selectCleanup: [];
  openAutoTopics: [];
}>();

const twoYearsAgoMs = computed(() => Date.now() - 1000 * 60 * 60 * 24 * 365 * 2);

const stats = computed(() => {
  let tagged = 0;
  let archived = 0;
  let stale = 0;
  const langMap = new Map<string, number>();
  const ownerMap = new Map<string, { username: string; avatar: string; count: number }>();

  for (const s of stars) {
    if (s.tags.length > 0) tagged++;
    if (s.archived) archived++;
    else if (s.repositoryPushedAt && new Date(s.repositoryPushedAt).getTime() < twoYearsAgoMs.value) {
      stale++;
    }

    if (s.language) {
      langMap.set(s.language, (langMap.get(s.language) ?? 0) + 1);
    }

    const existingOwner = ownerMap.get(s.owner.username);
    if (existingOwner) {
      existingOwner.count++;
    } else {
      ownerMap.set(s.owner.username, {
        username: s.owner.username,
        avatar: s.owner.avatar,
        count: 1,
      });
    }
  }

  const total = stars.length;
  const taggedPct = total > 0 ? Math.round((tagged / total) * 100) : 0;

  const topLanguages = [...langMap.entries()]
    .map(([name, count]) => ({
      name,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
      color: getLanguageColor(name),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const topOwners = [...ownerMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    total,
    tagged,
    untagged: total - tagged,
    taggedPct,
    archived,
    stale,
    needsCleanup: archived + stale,
    topLanguages,
    topOwners,
  };
});
</script>

<template>
  <UModal
    v-model:open="open"
    title="Library Insights"
    description="Overview of your GitHub stars organization, languages, and repository health."
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <div class="space-y-6">
        <!-- Summary Metrics -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="p-3.5 rounded-lg border border-default bg-elevated/40">
            <p class="text-xs text-muted">Total Stars</p>
            <p class="text-2xl font-semibold text-highlighted tabular-nums mt-1">
              {{ stats.total.toLocaleString() }}
            </p>
          </div>
          <div class="p-3.5 rounded-lg border border-default bg-elevated/40">
            <p class="text-xs text-muted">Organized</p>
            <p class="text-2xl font-semibold text-primary tabular-nums mt-1">
              {{ stats.taggedPct }}%
            </p>
            <p class="text-[11px] text-muted mt-0.5">
              {{ stats.tagged.toLocaleString() }} tagged · {{ tags.length }} tags
            </p>
          </div>
          <div class="p-3.5 rounded-lg border border-default bg-elevated/40">
            <p class="text-xs text-muted">Untagged</p>
            <p class="text-2xl font-semibold text-highlighted tabular-nums mt-1">
              {{ stats.untagged.toLocaleString() }}
            </p>
          </div>
          <button
            type="button"
            class="p-3.5 rounded-lg border border-default bg-elevated/40 hover:border-warning/60 text-left transition-colors"
            @click="open = false; emit('selectCleanup')"
          >
            <p class="text-xs text-muted">Needs Cleanup</p>
            <p class="text-2xl font-semibold text-warning tabular-nums mt-1">
              {{ stats.needsCleanup.toLocaleString() }}
            </p>
            <p class="text-[11px] text-muted mt-0.5">
              {{ stats.archived }} archived · {{ stats.stale }} stale (2y+)
            </p>
          </button>
        </div>

        <!-- Organization Progress Bar -->
        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-toned">Tagging Progress</span>
            <UButton
              v-if="stats.untagged > 0"
              label="Auto-tag from topics"
              icon="i-lucide-wand-sparkles"
              size="xs"
              color="primary"
              variant="soft"
              @click="open = false; emit('openAutoTopics')"
            />
          </div>
          <div class="h-2 w-full rounded-full bg-elevated overflow-hidden">
            <div
              class="h-full bg-primary transition-all duration-300"
              :style="{ width: `${stats.taggedPct}%` }"
            />
          </div>
        </div>

        <!-- Top Languages -->
        <div v-if="stats.topLanguages.length" class="space-y-2.5">
          <h3 class="text-xs font-medium text-muted">Top Languages</h3>
          <div class="space-y-2">
            <button
              v-for="lang in stats.topLanguages"
              :key="lang.name"
              type="button"
              class="w-full group flex items-center gap-3 text-left"
              @click="open = false; emit('selectLanguage', lang.name)"
            >
              <span class="w-28 text-xs text-toned group-hover:text-highlighted truncate flex items-center gap-1.5">
                <span class="size-2 rounded-full shrink-0" :style="{ backgroundColor: lang.color }" />
                {{ lang.name }}
              </span>
              <div class="flex-1 h-2 rounded-full bg-elevated overflow-hidden">
                <div
                  class="h-full rounded-full transition-all"
                  :style="{ width: `${Math.max(lang.pct, 2)}%`, backgroundColor: lang.color }"
                />
              </div>
              <span class="w-16 text-right text-xs text-muted tabular-nums">
                {{ lang.count.toLocaleString() }} ({{ lang.pct }}%)
              </span>
            </button>
          </div>
        </div>

        <!-- Most Starred Owners -->
        <div v-if="stats.topOwners.length" class="space-y-2.5">
          <h3 class="text-xs font-medium text-muted">Most Starred Owners</h3>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div
              v-for="owner in stats.topOwners"
              :key="owner.username"
              class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-default bg-elevated/30"
            >
              <span class="flex items-center gap-2 min-w-0">
                <UAvatar :src="owner.avatar" :alt="owner.username" size="2xs" />
                <span class="text-xs text-highlighted truncate">{{ owner.username }}</span>
              </span>
              <span class="text-xs text-muted tabular-nums">{{ owner.count }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end w-full">
        <UButton label="Close" color="neutral" variant="ghost" @click="open = false" />
      </div>
    </template>
  </UModal>
</template>
