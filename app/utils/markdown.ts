import DOMPurify from "dompurify";
import { marked } from "marked";

export interface MarkdownContext {
  owner?: string;
  repo?: string;
  branch?: string | null;
}

const ALERT_META: Record<string, { label: string; kind: string }> = {
  NOTE: { label: "Note", kind: "note" },
  TIP: { label: "Tip", kind: "tip" },
  IMPORTANT: { label: "Important", kind: "important" },
  WARNING: { label: "Warning", kind: "warning" },
  CAUTION: { label: "Caution", kind: "caution" },
};

function isRelativeUrl(href: string): boolean {
  if (!href) return false;
  if (href.startsWith("#")) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) return false;
  if (href.startsWith("//")) return false;
  return true;
}

function resolveGitHubUrl(
  rawUrl: string,
  context: MarkdownContext,
  kind: "blob" | "raw",
): string {
  if (!context.owner || !context.repo || !isRelativeUrl(rawUrl)) {
    return rawUrl;
  }

  const branch = context.branch || "HEAD";
  const cleaned = rawUrl.replace(/^\.?\//, "");

  if (kind === "raw") {
    return `https://raw.githubusercontent.com/${context.owner}/${context.repo}/${branch}/${cleaned}`;
  }

  return `https://github.com/${context.owner}/${context.repo}/blob/${branch}/${cleaned}`;
}

function transformGitHubAlerts(html: string): string {
  return html.replace(
    /<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\r?\n)?([\s\S]*?)<\/blockquote>/gi,
    (_match, rawType: string, rest: string) => {
      const meta = ALERT_META[rawType.toUpperCase()] ?? ALERT_META.NOTE!;
      return `<div class="gh-alert gh-alert-${meta.kind}"><p class="gh-alert-title">${meta.label}</p><p>${rest.trimStart()}</div>`;
    },
  );
}

export function renderSafeMarkdown(
  source: string,
  context: MarkdownContext = {},
): string {
  if (!source.trim()) return "";

  const renderer = new marked.Renderer();
  const defaultLink = renderer.link.bind(renderer);
  const defaultImage = renderer.image.bind(renderer);

  renderer.link = (token) => {
    const resolvedHref = resolveGitHubUrl(token.href, context, "blob");
    const html = defaultLink({ ...token, href: resolvedHref });
    return html.replace("<a ", '<a target="_blank" rel="noopener noreferrer" ');
  };

  renderer.image = (token) => {
    const resolvedHref = resolveGitHubUrl(token.href, context, "raw");
    return defaultImage({ ...token, href: resolvedHref });
  };

  const parsedHtml = marked.parse(source, {
    gfm: true,
    breaks: false,
    renderer,
    async: false,
  });

  const withAlerts = transformGitHubAlerts(parsedHtml);

  if (import.meta.client) {
    return DOMPurify.sanitize(withAlerts, {
      USE_PROFILES: { html: true },
      ADD_ATTR: ["target", "rel", "class"],
    });
  }

  return "";
}

const SUPPORTED_LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  yml: "yaml",
  py: "python",
  rb: "ruby",
  rs: "rust",
  md: "markdown",
  vue: "vue",
  html: "html",
  css: "css",
  scss: "scss",
  json: "json",
  sql: "sql",
  php: "php",
  go: "go",
  java: "java",
  kotlin: "kotlin",
  swift: "swift",
  cpp: "cpp",
  c: "c",
  csharp: "csharp",
  cs: "csharp",
  dockerfile: "dockerfile",
  docker: "dockerfile",
  toml: "toml",
  xml: "xml",
  diff: "diff",
  graphql: "graphql",
};

export async function highlightCodeBlocksInElement(
  container: HTMLElement,
  isDark: boolean,
): Promise<void> {
  if (!import.meta.client) return;

  const codeElements = container.querySelectorAll<HTMLElement>("pre > code[class*='language-']");
  if (codeElements.length === 0) return;

  const { codeToHtml } = await import("shiki");
  const theme = isDark ? "github-dark-default" : "github-light-default";

  await Promise.all(
    Array.from(codeElements).map(async (codeEl) => {
      const preEl = codeEl.parentElement;
      if (!preEl || preEl.dataset.highlightedTheme === theme) return;

      const langMatch = codeEl.className.match(/language-([a-zA-Z0-9#+-]+)/);
      const rawLang = langMatch?.[1]?.toLowerCase();
      if (!rawLang) return;

      const lang = SUPPORTED_LANG_ALIASES[rawLang] ?? rawLang;
      const code = codeEl.textContent ?? "";
      if (!code.trim() || code.length > 25_000) return;

      try {
        const highlighted = await codeToHtml(code, { lang, theme });
        const safeHighlighted = DOMPurify.sanitize(highlighted, {
          USE_PROFILES: { html: true },
          ADD_ATTR: ["style", "class", "tabindex"],
        });

        const wrapper = document.createElement("div");
        wrapper.innerHTML = safeHighlighted;
        const newPre = wrapper.firstElementChild as HTMLElement | null;
        if (newPre) {
          newPre.dataset.highlightedTheme = theme;
          preEl.replaceWith(newPre);
        }
      } catch {
        // Unsupported language: keep clean fallback <pre><code>
      }
    }),
  );
}
