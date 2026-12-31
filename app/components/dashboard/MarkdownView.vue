<script setup lang="ts">
import { highlightCodeBlocksInElement, renderSafeMarkdown } from "~/utils/markdown";

const {
  content,
  owner,
  repo,
  branch,
} = defineProps<{
  content: string;
  owner?: string;
  repo?: string;
  branch?: string | null;
}>();

const colorMode = useColorMode();
const articleRef = useTemplateRef<HTMLElement>("article");

const renderedHtml = computed(() =>
  renderSafeMarkdown(content, {
    owner,
    repo,
    branch,
  }),
);

watch(
  [renderedHtml, () => colorMode.value],
  async () => {
    if (!import.meta.client) return;
    await nextTick();
    if (articleRef.value) {
      await highlightCodeBlocksInElement(articleRef.value, colorMode.value === "dark");
    }
  },
  { immediate: true },
);
</script>

<template>
  <!-- Content is sanitized via DOMPurify inside renderSafeMarkdown -->
  <article ref="article" class="markdown-body" v-html="renderedHtml" />
</template>
