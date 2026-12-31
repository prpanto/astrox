<script setup lang="ts">
useHead({
  titleTemplate: (title) => (title ? `${title} · Astrox` : "Astrox — Organize Your GitHub Stars"),
  htmlAttrs: {
    lang: "en",
  },
});
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }">
    <NuxtPage />
  </UApp>
</template>
