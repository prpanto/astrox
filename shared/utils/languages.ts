export const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Vue: "#41b883",
  Python: "#3572a5",
  Rust: "#dea584",
  Go: "#00add8",
  PHP: "#4f5d95",
  Ruby: "#701516",
  Java: "#b07219",
  Kotlin: "#a97bff",
  Swift: "#f05138",
  "C#": "#178600",
  "C++": "#f34b7d",
  C: "#555555",
  Shell: "#89e051",
  HTML: "#e34c26",
  CSS: "#663399",
  SCSS: "#c6538c",
  Svelte: "#ff3e00",
  Astro: "#ff5a03",
  Dart: "#00b4ab",
  Elixir: "#6e4a7e",
  Zig: "#ec915c",
  Lua: "#000080",
  Nix: "#7e7eff",
  SQL: "#e38c00",
  Dockerfile: "#384d54",
  Markdown: "#083fa1",
};

export function getLanguageColor(language: string | null | undefined): string {
  if (!language) return "#71717a";
  return LANGUAGE_COLORS[language] ?? "#94a3b8";
}

export const TAG_COLORS = [
  "#38bdf8", // Sky
  "#818cf8", // Indigo
  "#a78bfa", // Violet
  "#f472b6", // Pink
  "#fb7185", // Rose
  "#fb923c", // Orange
  "#facc15", // Yellow
  "#4ade80", // Green
  "#2dd4bf", // Teal
  "#94a3b8", // Slate
] as const;
