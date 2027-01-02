<script setup lang="ts">
import type { AiTagSuggestion, TagItem } from "~~/shared/types/astral";

const open = defineModel<boolean>("open", { default: false });

const { existingTags, selectedRepoIds = [] } = defineProps<{
  existingTags: TagItem[];
  selectedRepoIds?: string[];
}>();

const emit = defineEmits<{
  applied: [];
}>();

const toast = useToast();
const allowNewTags = shallowRef(true);
const useSelectedScope = shallowRef(false);
const batchSize = shallowRef(15);
const generating = shallowRef(false);
const applying = shallowRef(false);
const errorMessage = shallowRef<string | null>(null);
const suggestions = ref<AiTagSuggestion[]>([]);
const approvedRepoIds = ref<Set<string>>(new Set());

const tagMap = computed(() => new Map(existingTags.map((t) => [t.id, t])));

watch(open, (isOpen) => {
  if (isOpen) {
    useSelectedScope.value = selectedRepoIds.length > 0;
    errorMessage.value = null;
  }
});

async function generateSuggestions() {
  generating.value = true;
  errorMessage.value = null;
  try {
    const res = await $fetch<{ suggestions: AiTagSuggestion[] }>("/api/ai/auto-tag", {
      method: "POST",
      body: {
        action: "preview",
        repoIds: useSelectedScope.value && selectedRepoIds.length > 0
          ? selectedRepoIds.slice(0, 25)
          : undefined,
        limit: batchSize.value,
        allowNewTags: allowNewTags.value,
      },
    });
    suggestions.value = res.suggestions;
    approvedRepoIds.value = new Set(res.suggestions.map((s) => s.repoId));
    if (res.suggestions.length === 0) {
      toast.add({
        title: "No untagged repositories to process",
        color: "neutral",
      });
    }
  } catch (err) {
    errorMessage.value =
      (err as { data?: { statusMessage?: string }; message?: string })?.data?.statusMessage ||
      (err instanceof Error ? err.message : "Could not generate AI tag suggestions.");
  } finally {
    generating.value = false;
  }
}

function toggleApprove(repoId: string) {
  const next = new Set(approvedRepoIds.value);
  if (next.has(repoId)) next.delete(repoId);
  else next.add(repoId);
  approvedRepoIds.value = next;
}

const approvedCount = computed(() => approvedRepoIds.value.size);

async function applySelected() {
  const chosen = suggestions.value.filter((s) => approvedRepoIds.value.has(s.repoId));
  if (chosen.length === 0) return;

  applying.value = true;
  errorMessage.value = null;
  try {
    const res = await $fetch<{
      tagsCreated: number;
      reposTagged: number;
      assignmentsCreated: number;
    }>("/api/ai/auto-tag", {
      method: "POST",
      body: {
        action: "apply",
        assignments: chosen.map((s) => ({
          repoId: s.repoId,
          existingTagIds: s.existingTagIds,
          newTagNames: s.suggestedNewTags,
        })),
      },
    });

    toast.add({
      title: "AI tags applied",
      description: `${res.reposTagged} repos tagged · ${res.tagsCreated} new tags created.`,
      color: "success",
      icon: "i-lucide-sparkles",
    });

    suggestions.value = [];
    approvedRepoIds.value = new Set();
    emit("applied");
    open.value = false;
  } catch (err) {
    errorMessage.value =
      (err as { data?: { statusMessage?: string }; message?: string })?.data?.statusMessage ||
      (err instanceof Error ? err.message : "Could not apply AI tags.");
  } finally {
    applying.value = false;
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="AI Auto-Tag Repositories"
    description="Let Gemini analyze repository descriptions and languages to assign existing tags or suggest clean new ones — even for repos without GitHub topics."
    :ui="{ content: 'max-w-2xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <div class="rounded-lg border border-default bg-elevated/40 p-3.5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2 text-xs">
              <UButton
                v-if="selectedRepoIds.length > 0"
                :label="`Selected (${Math.min(selectedRepoIds.length, 25)})`"
                size="xs"
                :color="useSelectedScope ? 'primary' : 'neutral'"
                :variant="useSelectedScope ? 'soft' : 'ghost'"
                @click="useSelectedScope = true"
              />
              <UButton
                :label="`Next ${batchSize} Untagged`"
                size="xs"
                :color="!useSelectedScope ? 'primary' : 'neutral'"
                :variant="!useSelectedScope ? 'soft' : 'ghost'"
                @click="useSelectedScope = false"
              />
            </div>

            <USwitch
              v-model="allowNewTags"
              label="Allow new tag suggestions"
              size="xs"
            />
          </div>

          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] text-muted">
              Reviews up to 25 repos per batch. You can uncheck any suggestion before applying.
            </p>
            <UButton
              label="Generate Suggestions"
              icon="i-lucide-sparkles"
              size="xs"
              color="primary"
              :loading="generating"
              @click="generateSuggestions"
            />
          </div>
        </div>

        <UAlert
          v-if="errorMessage"
          color="error"
          variant="subtle"
          icon="i-lucide-alert-circle"
          :description="errorMessage"
        />

        <div v-if="generating" class="space-y-2.5">
          <USkeleton v-for="i in 4" :key="i" class="h-16 w-full" />
        </div>

        <div
          v-else-if="suggestions.length > 0"
          class="space-y-2 max-h-[48vh] overflow-y-auto pr-1"
        >
          <div
            v-for="item in suggestions"
            :key="item.repoId"
            class="rounded-lg border p-3 transition-colors cursor-pointer"
            :class="
              approvedRepoIds.has(item.repoId)
                ? 'border-primary/40 bg-primary/5'
                : 'border-default bg-default opacity-60'
            "
            @click="toggleApprove(item.repoId)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-2">
                  <UIcon
                    :name="approvedRepoIds.has(item.repoId) ? 'i-lucide-check-square' : 'i-lucide-square'"
                    class="size-4 shrink-0"
                    :class="approvedRepoIds.has(item.repoId) ? 'text-primary' : 'text-muted'"
                  />
                  <span class="font-mono text-xs font-semibold text-highlighted truncate">
                    {{ item.fullName }}
                  </span>
                  <span v-if="item.language" class="text-[11px] text-muted">
                    · {{ item.language }}
                  </span>
                </div>
                <p v-if="item.reason" class="text-[11px] text-muted pl-6">
                  {{ item.reason }}
                </p>
              </div>
            </div>

            <div class="mt-2 pl-6 flex flex-wrap gap-1.5">
              <span
                v-for="tagId in item.existingTagIds"
                :key="tagId"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-elevated border border-default text-highlighted"
              >
                <span
                  class="size-1.5 rounded-full"
                  :style="{ backgroundColor: tagMap.get(tagId)?.color || '#38bdf8' }"
                />
                {{ tagMap.get(tagId)?.name || 'Tag' }}
              </span>

              <UBadge
                v-for="newTag in item.suggestedNewTags"
                :key="newTag"
                :label="`+ ${newTag}`"
                color="primary"
                variant="subtle"
                size="xs"
              />
            </div>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex items-center justify-between gap-2 w-full">
        <span class="text-xs text-muted">
          {{ approvedCount }} of {{ suggestions.length }} selected
        </span>
        <div class="flex items-center gap-2">
          <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
          <UButton
            :label="`Apply to ${approvedCount} repos`"
            icon="i-lucide-check"
            color="primary"
            :disabled="approvedCount === 0"
            :loading="applying"
            @click="applySelected"
          />
        </div>
      </div>
    </template>
  </UModal>
</template>
