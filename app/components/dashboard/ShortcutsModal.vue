<script setup lang="ts">
const open = defineModel<boolean>("open", { default: false });

const shortcuts = [
  { keys: ["meta", "K"], description: "Open command palette (searches all stars)" },
  { keys: ["/"], description: "Focus search bar" },
  { keys: ["J"], description: "Select next repository" },
  { keys: ["K"], description: "Select previous repository" },
  { keys: ["T"], description: "Add tag to selected repository" },
  { keys: ["R"], description: "Switch to README tab" },
  { keys: ["L"], description: "Switch to Releases tab" },
  { keys: ["O"], description: "Open selected repository on GitHub" },
  { keys: ["A"], description: "Open Ask My Stars AI assistant" },
  { keys: ["S"], description: "Quick sync stars from GitHub" },
  { keys: ["Shift", "Click"], description: "Select a range of repositories for bulk actions" },
  { keys: ["?"], description: "Show keyboard shortcuts" },
];
</script>

<template>
  <UModal
    v-model:open="open"
    title="Keyboard Shortcuts"
    description="Navigate and organize your GitHub stars without leaving the keyboard."
  >
    <template #body>
      <div class="divide-y divide-default">
        <div
          v-for="item in shortcuts"
          :key="item.description"
          class="flex items-center justify-between py-2.5 text-sm"
        >
          <span class="text-toned">{{ item.description }}</span>
          <div class="flex items-center gap-1">
            <UKbd v-for="key in item.keys" :key="key" :value="key" variant="subtle" />
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex justify-end w-full">
        <UButton label="Done" color="neutral" variant="ghost" @click="open = false" />
      </div>
    </template>
  </UModal>
</template>
