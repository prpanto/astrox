<script setup lang="ts">
import type { AstralExportPayload, StarredRepo, TagItem } from "~~/shared/types/astral";

const open = defineModel<boolean>("open", { default: false });

const {
  stars = [],
  filteredStars = [],
  tags = [],
  activeViewTitle = "All Stars",
  importing = false,
} = defineProps<{
  stars?: StarredRepo[];
  filteredStars?: StarredRepo[];
  tags?: TagItem[];
  activeViewTitle?: string;
  importing?: boolean;
}>();

const emit = defineEmits<{
  importData: [payload: AstralExportPayload | Record<string, unknown>];
}>();

const toast = useToast();
const { copy } = useClipboard();
const exporting = shallowRef(false);
const markdownScope = shallowRef<string>("__current__");
const fileInputRef = useTemplateRef<HTMLInputElement>("fileInput");

const markdownScopeOptions = computed(() => [
  { label: `Current view: ${activeViewTitle} (${filteredStars.length})`, value: "__current__" },
  { label: `All stars (${stars.length})`, value: "__all__" },
  ...tags.map((t) => ({ label: `Tag: ${t.name} (${t.starCount})`, value: `tag:${t.id}` })),
]);

function buildAwesomeMarkdown(): { title: string; markdown: string; count: number } {
  let targetStars = filteredStars;
  let title = activeViewTitle;

  if (markdownScope.value === "__all__") {
    targetStars = stars;
    title = "My GitHub Stars";
  } else if (markdownScope.value.startsWith("tag:")) {
    const tagId = markdownScope.value.slice(4);
    const matchedTag = tags.find((t) => t.id === tagId);
    title = matchedTag ? `Awesome ${matchedTag.name}` : "Tagged Stars";
    targetStars = stars.filter((s) => s.tags.some((t) => t.id === tagId));
  }

  const lines = [
    `# ${title}`,
    "",
    `> Curated with [Astrox](https://github.com/astralapp/astral) · ${targetStars.length} repositories`,
    "",
  ];

  for (const repo of targetStars) {
    const desc = repo.description ? ` — ${repo.description.replace(/\r?\n/g, " ")}` : "";
    const lang = repo.language ? ` \`${repo.language}\`` : "";
    lines.push(`- [${repo.fullName}](${repo.url})${lang}${desc}`);
  }

  return { title, markdown: `${lines.join("\n")}\n`, count: targetStars.length };
}

async function copyAwesomeMarkdown() {
  const { markdown, count } = buildAwesomeMarkdown();
  await copy(markdown);
  toast.add({
    title: "Markdown copied",
    description: `Copied awesome-list with ${count} repositories.`,
    color: "success",
    icon: "i-lucide-copy-check",
  });
}

function downloadAwesomeMarkdown() {
  const { title, markdown, count } = buildAwesomeMarkdown();
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.md`;
  link.click();
  URL.revokeObjectURL(url);
  toast.add({
    title: "Markdown exported",
    description: `Downloaded ${count} repositories as Markdown.`,
    color: "success",
    icon: "i-lucide-file-text",
  });
}

async function handleExport() {
  exporting.value = true;
  try {
    const data = await $fetch<AstralExportPayload>("/api/export");
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `astrox-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.add({
      title: "Backup exported",
      description: `Saved ${data.tags.length} tags, ${data.stars.length} annotated repos, and ${data.predicates.length} smart filters.`,
      color: "success",
      icon: "i-lucide-download",
    });
  } catch (error) {
    toast.add({
      title: "Export failed",
      description: error instanceof Error ? error.message : "Could not export backup.",
      color: "error",
    });
  } finally {
    exporting.value = false;
  }
}

async function handleFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as Record<string, unknown>;
    emit("importData", parsed);
  } catch {
    toast.add({
      title: "Invalid JSON file",
      description: "Please select a valid Astrox JSON backup file.",
      color: "error",
    });
  } finally {
    input.value = "";
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Export & Import Data"
    description="Export awesome-list Markdown, or back up and restore your tags and smart filters."
  >
    <template #body>
      <div class="space-y-4">
        <!-- Awesome-List Markdown Export -->
        <div class="p-4 rounded-lg border border-default bg-elevated/40 space-y-3">
          <div class="space-y-1">
            <h3 class="text-sm font-semibold text-highlighted">Export Awesome-List Markdown</h3>
            <p class="text-xs text-muted">
              Generate a shareable Markdown list from your current view, all stars, or any tag.
            </p>
          </div>

          <USelect
            v-model="markdownScope"
            :items="markdownScopeOptions"
            size="sm"
            class="w-full"
          />

          <div class="flex items-center gap-2">
            <UButton
              label="Copy Markdown"
              icon="i-lucide-copy"
              size="xs"
              color="primary"
              variant="soft"
              @click="copyAwesomeMarkdown"
            />
            <UButton
              label="Download .md"
              icon="i-lucide-file-text"
              size="xs"
              color="neutral"
              variant="outline"
              @click="downloadAwesomeMarkdown"
            />
          </div>
        </div>

        <!-- JSON Backup Export -->
        <div class="p-4 rounded-lg border border-default bg-elevated/40 flex items-center justify-between gap-4">
          <div class="space-y-1">
            <h3 class="text-sm font-semibold text-highlighted">Export JSON backup</h3>
            <p class="text-xs text-muted">
              Download all your tags, tag assignments, and smart filters as a portable JSON file.
            </p>
          </div>
          <UButton
            label="Export"
            icon="i-lucide-download"
            color="primary"
            variant="soft"
            :loading="exporting"
            @click="handleExport"
          />
        </div>

        <!-- JSON Backup Import -->
        <div class="p-4 rounded-lg border border-default bg-elevated/40 flex items-center justify-between gap-4">
          <div class="space-y-1">
            <h3 class="text-sm font-semibold text-highlighted">Import JSON backup</h3>
            <p class="text-xs text-muted">
              Merge tags, tag assignments, and smart filters from an Astrox export into your synced GitHub stars.
            </p>
          </div>
          <input
            ref="fileInput"
            type="file"
            accept="application/json,.json"
            class="hidden"
            @change="handleFileSelected"
          >
          <UButton
            label="Choose file"
            icon="i-lucide-upload"
            color="neutral"
            variant="outline"
            :loading="importing"
            @click="fileInputRef?.click()"
          />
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
