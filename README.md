# Astrox

Astrox is a fast, modern GitHub Stars organizer inspired by [Astral](https://github.com/astralapp/astral). Built for developers with hundreds or thousands of starred repositories, it turns your GitHub stars into a searchable, structured knowledge base with custom tags, rule-based smart filters, cached READMEs, release feeds, bulk cleanup tools, and real-time sync backed by NeonDB Postgres.

**Live Demo:** [https://astrox-prpanto.vercel.app](https://astrox-prpanto.vercel.app)

## Features

- **Fast Virtualized Library & AI Semantic Search** — Smooth scrolling across thousands of starred repositories with instant keyword search (`⌘K`), structured tokens (`tag:`, `lang:`, `topic:`, `owner:`, `license:`, `is:archived`, `is:untagged`), and **Hybrid Semantic Search** powered by `pgvector` + Gemini embeddings.
- **Ask My Stars (RAG & Stack Recommender)** — Ask natural-language questions, compare starred tools, or build a tech stack grounded strictly in your own starred repositories (`a`).
- **Incremental & Real-Time Sync** — Run a **Quick Sync** to pull only newly starred repositories or a **Full Re-Sync**, with live progress and multi-tab updates streamed via Server-Sent Events (SSE).
- **Tags & AI Auto-Tagging** — Create color-coded tags, drag and drop repositories directly onto sidebar tags, auto-tag from GitHub topics, or preview & apply **AI Auto-Tag** suggestions even for repos without topics.
- **Smart Predicate Filters (with AI Builder)** — Build rule-based filters manually or from a natural-language prompt, with optional auto-tagging of matching repositories.
- **READMEs, Releases & AI Summaries** — Read cached, sanitized GitHub READMEs with Shiki syntax highlighting, GitHub Alerts, cached 3-bullet **AI TL;DR** summaries, **Similar Starred Repos** (zero extra API calls via `pgvector`), and **Release Notes Summaries**.
- **Bulk Actions, Cleanup & Duplicate Detector** — Batch-tag or unstar repositories, spot archived/stale repos in **Needs Cleanup**, and detect overlapping/duplicate starred libraries via `pgvector` clustering.
- **Library Insights & Backup** — Inspect language distribution, tag coverage, and top topics, export your library as JSON or an Awesome-List Markdown file, and import backups anytime.
- **Keyboard-First Workflow** — Navigate stars with `j` / `k`, focus search with `/`, open `⌘K` command palette, tag with `t`, switch between README (`r`) and Releases (`l`), or press `?` for all shortcuts.

## Tech Stack

- **Framework:** [Nuxt 4](https://nuxt.com/) & [Vue 3](https://vuejs.org/)
- **UI:** [Nuxt UI v4](https://ui.nuxt.com/) & [Tailwind CSS v4](https://tailwindcss.com/)
- **State & Data Fetching:** [Pinia](https://pinia.vuejs.org/) & [Pinia Colada](https://pinia-colada.esm.dev/)
- **Database:** [NeonDB Postgres](https://neon.com/) (`pgvector`) with [Drizzle ORM](https://orm.drizzle.team/)
- **AI / RAG:** [Vercel AI SDK](https://ai-sdk.dev/) with Google Gemini (`gemini-embedding-001` & `gemini-3.5-flash-lite`, provider-agnostic)
- **Authentication:** GitHub OAuth via [Neon Managed Better Auth](https://neon.com/docs/auth/overview)

## Setup

1. Install dependencies:

```bash
pnpm install
```

2. Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

- `DATABASE_URL` / `DATABASE_URL_UNPOOLED` — Pulled by `neon init` / `neon deploy`
- `NEON_AUTH_BASE_URL` / `NEON_AUTH_JWKS_URL` — Pulled by `neon deploy` when `auth: true` is declared in `neon.ts`
- `NEON_AUTH_COOKIE_SECRET` — Random 32+ character secret (`openssl rand -base64 32`) for cached session cookies
- `GEMINI_API_KEY` — Google AI Studio API key for Gemini embeddings, RAG search, summaries, and AI helpers (optional overrides: `AI_CHAT_MODEL`, `AI_EMBEDDING_MODEL`)

3. Push the Drizzle schema to NeonDB:

```bash
pnpm db:push
```

4. Start the development server:

```bash
pnpm dev
```

> When deploying to production (Vercel, Netlify, etc.), add your production URL to Neon Auth's trusted domains allowlist:
> ```bash
> npx neon@latest neon-auth domain add https://your-domain.example.com
> ```

## Scripts

- `pnpm dev` — Start development server
- `pnpm build` — Build for production
- `pnpm preview` — Preview production build
- `pnpm typecheck` — Run `nuxt typecheck` (`vue-tsc`)
- `pnpm db:generate` — Generate Drizzle SQL migrations
- `pnpm db:push` — Push schema directly to NeonDB
- `pnpm db:studio` — Open Drizzle Studio
