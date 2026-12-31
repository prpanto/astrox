# Astrox

An [Astral](https://github.com/astralapp/astral)-inspired GitHub Stars organizer built with **Nuxt 4**, **Vue 3**, **Nuxt UI v4**, **Pinia + Pinia Colada**, **Better Auth**, **Drizzle ORM**, and **NeonDB Postgres** with real-time updates.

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

## Scripts

- `pnpm dev` — Start development server
- `pnpm build` — Build for production
- `pnpm preview` — Preview production build
- `pnpm typecheck` — Run `nuxt typecheck` (`vue-tsc`)
- `pnpm db:generate` — Generate Drizzle SQL migrations
- `pnpm db:push` — Push schema directly to NeonDB
- `pnpm db:studio` — Open Drizzle Studio
