export default defineNuxtConfig({
  compatibilityDate: "2026-12-31",

  // debug: true,

  devtools: {
    enabled: true,
  },

  modules: [
    "@nuxt/ui",
    "@vueuse/nuxt",
    "@pinia/nuxt",
    "@pinia/colada-nuxt",
  ],

  css: [
    "~/assets/css/main.css",
  ],

  nitro: {
    experimental: {
      tasks: true,
    },
  },
});