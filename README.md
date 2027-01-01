# Astrox

Astrox is a fast, modern GitHub Stars organizer inspired by [Astral](https://github.com/astralapp/astral). Built for developers with hundreds or thousands of starred repositories, it turns your GitHub stars into a searchable, structured knowledge base with custom tags, rule-based smart filters, cached READMEs, release feeds, bulk cleanup tools, and real-time sync backed by NeonDB Postgres.

**Live Demo:** [https://astrox-prpanto.vercel.app](https://astrox-prpanto.vercel.app)

## Features

- **Fast Virtualized Library** — Smooth scrolling across thousands of starred repositories with instant full-library search (`⌘K` / `Ctrl+K`) and structured query tokens (`tag:`, `lang:`, `topic:`, `owner:`, `license:`, `is:archived`, `is:untagged`).
- **Incremental & Real-Time Sync** — Run a **Quick Sync** to pull only newly starred repositories or a **Full Re-Sync**, with live progress and multi-tab updates streamed via Server-Sent Events (SSE).
- **Tags & Auto-Tagging** — Create color-coded tags, drag and drop repositories directly onto sidebar tags, sort tags manually or by count, or bulk-create tags from your repositories' GitHub topics.
- **Smart Predicate Filters** — Build dynamic rule-based filters combining language, tags, star counts, topics, license, description, and archived status, with optional auto-tagging of matching repositories.
- **READMEs & Releases** — Read cached, sanitized GitHub READMEs with Shiki syntax highlighting and GitHub Alerts (`[!NOTE]`, `[!WARNING]`, etc.), and browse published GitHub Releases side by side.
- **Bulk Actions & Cleanup** — Select multiple repositories to batch-tag, remove tags, or unstar on GitHub, and use the **Needs Cleanup** view to spot archived or stale repositories (2+ years without pushes).
- **Library Insights & Backup** — Inspect language distribution, tag coverage, and top topics, export your library as JSON or an Awesome-List Markdown file, and import backups anytime.
- **Keyboard-First Workflow** — Navigate stars with `j` / `k`, focus search with `/`, open `⌘K` command palette, tag with `t`, switch between README (`r`) and Releases (`l`), or press `?` for all shortcuts.

## Tech Stack

- **Framework:** [Nuxt 4](https://nuxt.com/) & [Vue 3](https://vuejs.org/)
- **UI:** [Nuxt UI v4](https://ui.nuxt.com/) & [Tailwind CSS v4](https://tailwindcss.com/)
- **State & Data Fetching:** [Pinia](https://pinia.vuejs.org/) & [Pinia Colada](https://pinia-colada.esm.dev/)
- **Database:** [NeonDB Postgres](https://neon.com/) with [Drizzle ORM](https://orm.drizzle.team/)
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
