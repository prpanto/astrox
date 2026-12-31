<script setup lang="ts">
import type { TagItem } from "~~/shared/types/astral";
import { TAG_COLORS } from "~~/shared/utils/languages";

const open = defineModel<boolean>("open", { default: false });

const {
  tag = null,
  submitting = false,
} = defineProps<{
  tag?: TagItem | null;
  submitting?: boolean;
}>();

const emit = defineEmits<{
  submit: [payload: { id?: string; name: string; color: string; description: string | null }];
}>();

const name = shallowRef("");
const color = shallowRef<string>(TAG_COLORS[0]);
const description = shallowRef("");

watch(
  () => [open.value, tag] as const,
  ([isOpen, current]) => {
    if (!isOpen) return;
    if (current) {
      name.value = current.name;
      color.value = current.color;
      description.value = current.description ?? "";
    } else {
      name.value = "";
      color.value = TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)] ?? "#38bdf8";
      description.value = "";
    }
  },
  { immediate: true },
);

const isEditing = computed(() => Boolean(tag));

function handleSubmit() {
  const trimmed = name.value.trim();
  if (!trimmed) return;
  emit("submit", {
    id: tag?.id,
    name: trimmed,
    color: color.value,
    description: description.value.trim() || null,
  });
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="isEditing ? 'Edit tag' : 'Create tag'"
    :description="isEditing ? 'Update the tag name, color, or description.' : 'Group related GitHub stars with a custom tag.'"
  >
    <template #body>
      <form id="tag-modal-form" class="space-y-4" @submit.prevent="handleSubmit">
        <UFormField label="Name" required>
          <UInput
            v-model="name"
            placeholder="e.g. Vue Ecosystem, CLI Tools, Read Later"
            autofocus
            class="w-full"
          />
        </UFormField>

        <UFormField label="Color">
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-for="swatch in TAG_COLORS"
              :key="swatch"
              type="button"
              class="size-7 rounded-full transition-transform hover:scale-110 focus:outline-none"
              :class="color === swatch ? 'ring-2 ring-offset-2 ring-offset-default ring-primary scale-110' : ''"
              :style="{ backgroundColor: swatch }"
              :aria-label="`Select color ${swatch}`"
              @click="color = swatch"
            />
          </div>
        </UFormField>

        <UFormField label="Description" hint="Optional">
          <UInput
            v-model="description"
            placeholder="Short note about what belongs in this tag"
            class="w-full"
          />
        </UFormField>
      </form>
    </template>

    <template #footer>
      <div class="flex justify-end gap-2 w-full">
        <UButton label="Cancel" color="neutral" variant="ghost" @click="open = false" />
        <UButton
          type="submit"
          form="tag-modal-form"
          :label="isEditing ? 'Save changes' : 'Create tag'"
          color="primary"
          :disabled="!name.trim()"
          :loading="submitting"
        />
      </div>
    </template>
  </UModal>
</template>
