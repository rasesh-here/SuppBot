# SuppBot Agent Context & Guidelines

This file records the working architecture, design constraints, and engineering rules established across development so any agent or contributor can continue seamlessly without breaking conventions.

Version: `v2.0.0` (multi-site self-hosted AI support layer with static showcase frontend).

> Keep this file up to date whenever features, architecture, routes, or constraints change.

## Workspace Overview

- **Root (`d:\CODES\SuppBot`)**: npm/pnpm workspace with unified `knip.json` covering both `backend` and `frontend`, central root `env.js` + `.env` (loaded across backend, frontend via `vite.envDir`, and dev runner), plus `scripts/dev.js` (`pnpm dev`) running the backend API (`:3001`) and Astro + Vite HMR (`:4321`) concurrently.
- **Backend (`backend/`)**:
  - `server.js`: Express 5 app creation, security/CORS headers, static assets, health/status/config endpoints, maintenance scheduler, and `startServer()`.
  - `routes/chatRoutes.js`: `/chat`, `/chat/stream` (SSE), `/feedback`, `/handoff`, `/conversation/end`, greeting/small-talk handling, and honest refusal handling.
  - `routes/adminRoutes.js`: `/api/admin/*`, `/api/webhooks/git*`, `/api/stats`, `/api/unanswered`, `/dashboard`, `/metrics`.
  - `config.js`: Reads root `.env` via `../env.js` and loads/saves multi-site config, tokens, models, limits, and default-deny origin allowlists in SQLite (`suppbot.db`).
  - `db.js`: Built-in `node:sqlite` with WAL mode (`suppbot.db`, `.db-wal`, `.db-shm`) and FTS5 virtual table.
  - `rag.js`: Markdown/text heading-aware chunking and BM25 FTS5 retrieval.
  - `docsStore.js`: In-app `.md`/`.mdx`/`.txt` document management and Git repository sync + webhook signature verification.
  - `analytics.js`: Conversation/questions/feedback/usage logging, dashboards, health queries, retention purge, CSV/JSON export (with spreadsheet formula neutralization).
  - `gaps.js`: Missed-question clustering, gap lifecycle (`open`, `drafted`, `fixed`, `verified`), and 7-day verification.
  - `aiClient.js`: Provider routing (`openaiCompatible`, `anthropic`, `fake`), primary/fallback chain, startup check for every configured model in each site chain (`CHECK_TIMEOUT_MS = 15_000`).
  - `privacy.js`: Automatic PII redaction (emails, phones, cards, API keys) before storage and per-site monthly salted IP hashing.
  - `rateLimiter.js`: In-memory per-IP/per-site/global limits (hashed IP keys), handoff limits, admin login failure throttling, and `TRUST_PROXY`-aware client IP resolution.
  - `security.js`: Widget token auth, strict default-deny origin guard (requires Origin, except same-origin browser GETs), injection pre-check, signed session cookies with a per-database session secret, and browser-safe 401 handling (never sends `WWW-Authenticate: Basic` to browser requests).
  - `handoff.js`: Consent-gated Slack and Discord webhook delivery.
  - `public/widget.js` & `public/widget.css`: Zero-dependency Shadow-DOM chat widget (< 1000 lines, CSS custom properties scoped inside `:host`).
- **Frontend (`frontend/`)**:
  - `src/config/site.ts`: Central source for brand metadata, copy, widget attributes, FAQ, demo widget settings, and Umami env config.
  - `src/config/theme.ts` & `src/styles/theme.css`: Central daisyUI v5 themes (`suppbot-light`, `suppbot-dark`) and meta theme colors (`#f5f5f3`, `#0f1217`).
  - `src/layouts/BaseLayout.astro`: Canonical URLs, OG/Twitter tags, JSON-LD, anti-FOUC theme script, optional cookieless Umami analytics (on indexable pages), dev-only `DevAgentation`.
  - `src/pages/`: `index.astro`, `privacy.astro`, `terms.astro`, `thanks.astro`, `404.astro`, `login.astro`, `dashboard.astro`.
  - `src/components/dashboard/`: Modular dashboard views (`shared.tsx`, `OverviewTab.tsx`, `HealthTab.tsx`, `AnalyticsTabs.tsx`, `Modals.tsx`, `SiteSwitcher.tsx`) orchestrated by `DashboardApp.tsx`.

## Non-Negotiable Rules

1. **No em-dashes and no emojis**: Never use em-dash (`U+2014`) or emoji glyphs anywhere in code, UI copy, logs, comments, or documentation.
2. **File size cap**: Keep every source file strictly under `1000` lines; split large modules cleanly.
3. **Theme system**: Do not hardcode hex colors, `bg-white`, `text-slate-*`, cursive fonts, sloped/rotated badges, or decorative background grids in UI components. Always use daisyUI v5 / Tailwind v4 semantic tokens (`bg-base-100`, `text-base-content`, `border-base-300`, `btn-primary`, etc.) defined in `frontend/src/styles/theme.css` and `frontend/src/config/theme.ts`.
4. **No browser prompts**: Never use `alert()`, `confirm()`, `prompt()`, or trigger `WWW-Authenticate: Basic` prompts in browsers. Use `<dialog className="modal">` UI modals or `/login`.
5. **Security & multi-tenancy**: Keep default-deny `origins` per site (strict Origin matching, no unverified fallback), scope every database query by `site_id`, preserve PII redaction before storage, keep generated secrets out of defaults/examples, and keep secrets out of `widget.js`.
6. **Docs & checks truth**: Run `pnpm check` and `npx knip` after edits and keep documentation, public copy, and license claims aligned with actual codebase behavior.

## Theme Architecture

| Layer | File | What it controls |
| --- | --- | --- |
| Landing, login, dashboard | `frontend/src/styles/theme.css` | daisyUI v5 themes (`suppbot-light`, `suppbot-dark`): semantic colors, radii, border, depth |
| Fonts and focus rules | `frontend/src/styles/global.css` | Inter (UI) and JetBrains Mono (code) tokens, focus ring, reduced motion |
| Theme names / storage key | `frontend/src/config/theme.ts` | `suppbot-light`, `suppbot-dark`, `color-scheme` localStorage key |
| Embedded chat widget | `backend/public/widget.css` (`:host`) | `--sb-*` CSS custom properties for surface, text, border, primary, bubbles, shadows |
| Site copy & links | `frontend/src/config/site.ts` | Headline, use cases, FAQ, GitHub / Ko-fi / portfolio links |

Icons come from `@phosphor-icons/react` (`regular` for nav, `bold`/`fill` for active or compact controls).
