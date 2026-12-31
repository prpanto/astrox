<script setup lang="ts">
import type { StarredRepo, TagItem } from "~~/shared/types/astral";
import { slugify } from "~~/shared/utils/string";

const open = defineModel<boolean>("open", { default: false });

const {
  stars,
  existingTags,
  submitting = false,
} = defineProps<{
  stars: StarredRepo[];
  existingTags: TagItem[];
  submitting?: boolean;
}>();

const emit = defineEmits<{
  apply: [topics: string[]];
}>();

const search = shallowRef("");
const selectedTopics = ref<string[]>([]);

const existingSlugs = computed(() => new Set(existingTags.map((t) => t.slug)));

const topicStats = computed(() => {
  const map = new Map<string, number>();
  for (const s of stars) {
    for (const raw of s.topics) {
      const topic = raw.trim().toLowerCase();
      if (!topic) continue;
      map.set(topic, (map.get(topic) ?? 0) + 1);
    }
  }

  return [...map.entries()]
    .map(([name, count]) => ({
      name,
      count,
      exists: existingSlugs.value.has(slugify(name)),
    }))
    .filter((item) => item.count >= 2)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
});

const visibleTopics = computed(() => {
  const q = search.value.trim().toLowerCase();
  const list = q
    ? topicStats.value.filter((t) => t.name.includes(q))
    : topicStats.value;
  return list.slice(0, 80);
});

watch(open, (isOpen) => {
  if (isOpen) {
    search.value = "";
    selectedTopics.value = [];
  }
});

function toggleTopic(name: string) {
  const next = new Set(selectedTopics.value);
  if (next.has(name)) next.delete(name);
  else if (next.size < 50) next.add(name);
  selectedTopics.value = [...next];
}

function selectTop(count: number) {
  selectedTopics.value = visibleTopics.value.slice(0, count).map((t) => t.name);
}

const estimatedReposCount = computed(() => {
  if (selectedTopics.value.length === 0) return 0;
  const chosen = new Set(selectedTopics.value);
  let total = 0;
  for (const s of stars) {
    if (s.topics.some((t) => chosen.has(t.toLowerCase()))) {
      total++;
    }
  }
  return total;
});

function handleApply() {
  if (selectedTopics.value.length === 0) return;
  emit("apply", [...selectedTopics.value]);
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Auto-Tag from GitHub Topics"
    description="Promote recurring GitHub repository topics into Astrox tags and tag matching stars in one step."
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Filter topics (e.g. vue, typescript, cli, ai)..."
            size="sm"
            class="flex-1 min-w-52"
          />

          <div class="flex items-center gap-1.5">
            <UButton
              label="Top 10"
              size="xs"
              color="neutral"
              variant="soft"
              @click="selectTop(10)"
            />
            <UButton
              label="Top 25"
              size="xs"
              color="neutral"
              variant="soft"
              @click="selectTop(25)"
            />
            <UButton
              v-if="selectedTopics.length"
              label="Clear"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="selectedTopics = []"
            />
          </div>
        </div>

        <div v-if="visibleTopics.length === 0" class="py-10 text-center text-sm text-muted">
          No recurring GitHub topics found across your synced stars.
        </div>

        <div v-else class="max-h-80 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
          <button
            v-for="topic in visibleTopics"
            :key="topic.name"
            type="button"
            class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left text-sm transition-colors"
            :class="
              selectedTopics.includes(topic.name)
                ? 'border-primary bg-primary/10 text-highlighted'
                : 'border-default bg-elevated/40 text-toned hover:border-accented'
            "
            @click="toggleTopic(topic.name)"
          >
            <span class="flex items-center gap-2 min-w-0">
              <UIcon
                :name="selectedTopics.includes(topic.name) ? 'i-lucide-check-square' : 'i-lucide-square'"
                class="size-4 shrink-0"
                :class="selectedTopics.includes(topic.name) ? 'text-primary' : 'text-muted'"
              />
              <span class="truncate font-mono text-xs">#{{ topic.name }}</span>
              <UBadge
                v-if="topic.exists"
                label="existing"
                size="xs"
                color="neutral"
                variant="subtle"
              />
            </span>
            <span class="text-xs tabular-nums text-muted shrink-0">{{ topic.count }}</span>
          </button>
        </div>

        <div class="flex items-center justify-between text-xs text-muted pt-1 border-t border-default">
          <span>{{ selectedTopics.length }} / 50 topics selected</span>
          <span v-if="estimatedReposCount > 0" class="text-primary font-medium">
            Will tag {{ estimatedReposCount.toLocaleString() }} matching repositories
          </span>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
        <UButton
          label="Create & Apply Tags"
          icon="i-lucide-wand-sparkles"
          color="primary"
          :disabled="selectedTopics.length === 0"
          :loading="submitting"
          @click="handleApply"
        />
      </div>
    </template>
  </UModal>
</template>
