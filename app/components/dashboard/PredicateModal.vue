<script setup lang="ts">
import type {
  GeneratedPredicateDraft,
  PredicateFilter,
  PredicateOperator,
  PredicateRule,
  PredicateTarget,
  StarredRepo,
  TagItem,
} from "~~/shared/types/astral";
import { evaluatePredicate } from "~~/shared/utils/predicates";

const open = defineModel<boolean>("open", { default: false });

const {
  predicate = null,
  stars = [],
  tags = [],
  submitting = false,
} = defineProps<{
  predicate?: PredicateFilter | null;
  stars?: StarredRepo[];
  tags?: TagItem[];
  submitting?: boolean;
}>();

const emit = defineEmits<{
  submit: [
    payload: {
      id?: string;
      name: string;
      description: string | null;
      icon: string;
      matchMode: "all" | "any";
      rules: PredicateRule[];
      autoTagId: string | null;
    },
  ];
}>();

const name = shallowRef("");
const description = shallowRef("");
const icon = shallowRef("i-lucide-sparkles");
const matchMode = shallowRef<"all" | "any">("all");
const autoTagId = shallowRef<string>("__none__");
const rules = ref<PredicateRule[]>([]);
const aiPrompt = shallowRef("");
const generatingFilter = shallowRef(false);
const toast = useToast();

async function generateWithAi() {
  const trimmed = aiPrompt.value.trim();
  if (trimmed.length < 3 || generatingFilter.value) return;

  generatingFilter.value = true;
  try {
    const draft = await $fetch<GeneratedPredicateDraft>("/api/ai/predicate", {
      method: "POST",
      body: { prompt: trimmed },
    });
    name.value = draft.name;
    description.value = draft.description ?? "";
    icon.value = draft.icon;
    matchMode.value = draft.matchMode;
    rules.value = draft.rules.map((r) => ({ ...r }));
    toast.add({
      title: "Smart filter generated",
      description: `Created ${draft.rules.length} rule${draft.rules.length === 1 ? "" : "s"} — review and save.`,
      color: "success",
      icon: "i-lucide-sparkles",
    });
  } catch (error) {
    toast.add({
      title: "Could not generate filter",
      description:
        (error as { data?: { statusMessage?: string }; message?: string })?.data?.statusMessage ||
        (error instanceof Error ? error.message : "AI request failed."),
      color: "error",
    });
  } finally {
    generatingFilter.value = false;
  }
}

function createBlankRule(): PredicateRule {
  return {
    id: crypto.randomUUID(),
    target: "language",
    operator: "equals",
    value: "",
  };
}

watch(
  () => [open.value, predicate] as const,
  ([isOpen, current]) => {
    if (!isOpen) return;
    if (current) {
      name.value = current.name;
      description.value = current.description ?? "";
      icon.value = current.icon || "i-lucide-sparkles";
      matchMode.value = current.matchMode;
      autoTagId.value = current.autoTagId ?? "__none__";
      rules.value = current.rules.length
        ? current.rules.map((r) => ({ ...r }))
        : [createBlankRule()];
    } else {
      name.value = "";
      description.value = "";
      icon.value = "i-lucide-sparkles";
      matchMode.value = "all";
      autoTagId.value = "__none__";
      rules.value = [createBlankRule()];
    }
  },
  { immediate: true },
);

const autoTagOptions = computed(() => [
  { label: "None (filter only)", value: "__none__" },
  ...tags.map((t) => ({ label: `Auto-tag: ${t.name}`, value: t.id })),
]);

const targetItems: Array<{ label: string; value: PredicateTarget }> = [
  { label: "Language", value: "language" },
  { label: "Tag", value: "tag" },
  { label: "Topic", value: "topic" },
  { label: "Repo Name", value: "name" },
  { label: "Description", value: "description" },
  { label: "License", value: "license" },
  { label: "Stars Count", value: "stars" },
  { label: "Forks Count", value: "forks" },
  { label: "Archived", value: "archived" },
];

const iconOptions = [
  "i-lucide-sparkles",
  "i-lucide-filter",
  "i-lucide-flame",
  "i-lucide-rocket",
  "i-lucide-code-2",
  "i-lucide-bookmark",
  "i-lucide-cpu",
  "i-lucide-shield",
];

function getOperatorsForTarget(
  target: PredicateTarget,
): Array<{ label: string; value: PredicateOperator }> {
  if (target === "stars" || target === "forks") {
    return [
      { label: "greater than", value: "gt" },
      { label: "less than", value: "lt" },
      { label: "equals", value: "equals" },
      { label: "not equals", value: "not_equals" },
    ];
  }
  if (target === "archived") {
    return [
      { label: "is", value: "equals" },
      { label: "is not", value: "not_equals" },
    ];
  }
  return [
    { label: "contains", value: "contains" },
    { label: "does not contain", value: "not_contains" },
    { label: "equals", value: "equals" },
    { label: "not equals", value: "not_equals" },
    { label: "is empty", value: "is_empty" },
    { label: "is not empty", value: "is_not_empty" },
  ];
}

function handleTargetChange(rule: PredicateRule, nextTarget: PredicateTarget) {
  rule.target = nextTarget;
  const ops = getOperatorsForTarget(nextTarget);
  if (!ops.some((op) => op.value === rule.operator)) {
    rule.operator = ops[0]?.value ?? "contains";
  }
  if (nextTarget === "archived" && rule.value !== "true" && rule.value !== "false") {
    rule.value = "true";
  }
}

function addRule() {
  rules.value.push(createBlankRule());
}

function removeRule(index: number) {
  if (rules.value.length <= 1) return;
  rules.value.splice(index, 1);
}

const previewMatchCount = computed(() => {
  let count = 0;
  for (const s of stars) {
    if (evaluatePredicate(s, { matchMode: matchMode.value, rules: rules.value })) {
      count++;
    }
  }
  return count;
});

const isEditing = computed(() => Boolean(predicate));

function handleSubmit() {
  if (!name.value.trim() || rules.value.length === 0) return;
  emit("submit", {
    id: predicate?.id,
    name: name.value.trim(),
    description: description.value.trim() || null,
    icon: icon.value,
    matchMode: matchMode.value,
    rules: rules.value,
    autoTagId: autoTagId.value === "__none__" ? null : autoTagId.value,
  });
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="isEditing ? 'Edit smart filter' : 'Create smart filter'"
    description="Combine Astral-style predicate rules to dynamically filter or auto-tag matching repositories."
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <form id="predicate-modal-form" class="space-y-5" @submit.prevent="handleSubmit">
        <!-- Natural-Language AI Filter Generator -->
        <div class="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2">
          <div class="flex items-center gap-1.5 text-xs font-medium text-primary">
            <UIcon name="i-lucide-sparkles" class="size-3.5" />
            <span>Describe a filter in natural language (AI)</span>
          </div>
          <div class="flex items-center gap-2">
            <UInput
              v-model="aiPrompt"
              placeholder="e.g. TypeScript UI libraries over 5000 stars that are not archived..."
              size="sm"
              class="flex-1"
              :disabled="generatingFilter"
              @keydown.enter.prevent="generateWithAi"
            />
            <UButton
              label="Generate"
              icon="i-lucide-wand-sparkles"
              size="sm"
              color="primary"
              variant="soft"
              :loading="generatingFilter"
              :disabled="aiPrompt.trim().length < 3"
              @click="generateWithAi"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <UFormField label="Filter name" required class="sm:col-span-2">
            <UInput
              v-model="name"
              placeholder="e.g. Popular TypeScript Libraries"
              autofocus
              class="w-full"
            />
          </UFormField>

          <UFormField label="Match mode">
            <USelect
              v-model="matchMode"
              :items="[
                { label: 'Match ALL rules', value: 'all' },
                { label: 'Match ANY rule', value: 'any' },
              ]"
              class="w-full"
            />
          </UFormField>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-1.5">
            <span class="text-xs text-muted mr-1">Icon:</span>
            <UButton
              v-for="opt in iconOptions"
              :key="opt"
              :icon="opt"
              size="xs"
              :color="icon === opt ? 'primary' : 'neutral'"
              :variant="icon === opt ? 'soft' : 'ghost'"
              @click="icon = opt"
            />
          </div>

          <UBadge
            :label="`${previewMatchCount.toLocaleString()} matching ${previewMatchCount === 1 ? 'repo' : 'repos'}`"
            color="primary"
            variant="subtle"
            size="sm"
          />
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-muted">Rules</span>
            <UButton
              label="Add rule"
              icon="i-lucide-plus"
              size="xs"
              color="neutral"
              variant="soft"
              @click="addRule"
            />
          </div>

          <div
            v-for="(rule, index) in rules"
            :key="rule.id"
            class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg border border-default bg-elevated/40"
          >
            <USelect
              :model-value="rule.target"
              :items="targetItems"
              size="sm"
              class="sm:col-span-3"
              @update:model-value="handleTargetChange(rule, $event as PredicateTarget)"
            />

            <USelect
              v-model="rule.operator"
              :items="getOperatorsForTarget(rule.target)"
              size="sm"
              class="sm:col-span-4"
            />

            <div class="sm:col-span-4">
              <USelect
                v-if="rule.target === 'archived'"
                v-model="rule.value"
                :items="[
                  { label: 'Archived (true)', value: 'true' },
                  { label: 'Active (false)', value: 'false' },
                ]"
                size="sm"
                class="w-full"
              />
              <UInput
                v-else-if="rule.operator !== 'is_empty' && rule.operator !== 'is_not_empty'"
                v-model="rule.value"
                :type="rule.target === 'stars' || rule.target === 'forks' ? 'number' : 'text'"
                placeholder="Value..."
                size="sm"
                class="w-full"
              />
              <span v-else class="text-xs text-muted px-2">No value needed</span>
            </div>

            <div class="sm:col-span-1 flex justify-end">
              <UButton
                icon="i-lucide-x"
                size="xs"
                color="neutral"
                variant="ghost"
                :disabled="rules.length <= 1"
                @click="removeRule(index)"
              />
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <UFormField
            label="Auto-attach tag on sync"
            hint="Optional"
            description="Automatically tag matching repos whenever you sync GitHub stars."
          >
            <USelect
              v-model="autoTagId"
              :items="autoTagOptions"
              class="w-full"
            />
          </UFormField>

          <UFormField label="Description" hint="Optional">
            <UInput
              v-model="description"
              placeholder="Describe what this smart filter tracks"
              class="w-full"
            />
          </UFormField>
        </div>
      </form>
    </template>

    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
        <UButton
          type="submit"
          form="predicate-modal-form"
          :label="isEditing ? 'Save filter' : 'Create filter'"
          color="primary"
          :disabled="!name.trim()"
          :loading="submitting"
        />
      </div>
    </template>
  </UModal>
</template>
