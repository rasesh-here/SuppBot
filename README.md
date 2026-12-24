# SuppBot

**Ready to use · AI support Chatbot**

![SuppBot Hero](./backend/public/SuppBot.webp)

A lightweight, open-source AI support chatbot you can embed on any website. Answers customer questions directly from your docs.

## Features

- **Zero-Dependency Widget**: Single Shadow-DOM `<script>` tag (`widget.js`) for HTML, Vite, SvelteKit, Next.js, Nuxt, Astro, and more.
- **Flexible Docs**: Manage `.md`, `.mdx`, or `.txt` docs in the Dashboard, or sync from a Git repository.
- **Provider Agnostic**: Groq, OpenAI, Anthropic, OpenRouter, Mistral, and Gemini with an optional fallback chain. The boot check tests every configured model in the chain.
- **Dashboard & Analytics**: Multi-site management, knowledge gap tracking, PII redaction, and human handoffs at `/dashboard`.

---

## Setup & Running Locally

1. **Configure Environment Variables**:
   ```bash
   cp .env.example .env
   ```
   Add `GROQ_API_KEY` or `OPENAI_API_KEY` (and a `DASHBOARD_PASSWORD` for admin access) to `.env` at the repository root. `.env.example` leaves passwords and salts blank on purpose: set your own, or let SuppBot generate random salts in SQLite.

2. **Install & Start**:
   ```bash
   pnpm install
   pnpm dev
   ```

3. **Open in Browser**:
   - Landing & live demo: `http://localhost:4321`
   - Dashboard: `http://localhost:4321/dashboard`

For a keyless local run with the built-in fake model:
```bash
SUPPBOT_FAKE_AI=1 pnpm dev
```

---

## Commands & DX

| Command | Description |
|---|---|
| `pnpm dev` | Start backend API (`:3001`) and frontend Astro + Vite HMR (`:4321`) |
| `pnpm build` | Build static frontend into `frontend/dist/` |
| `pnpm test` | Run backend unit, integration, adversarial, and offline eval tests |
| `pnpm check` | Run frontend build, full backend test suite, and Knip |
| `npx knip` | Analyze the entire monorepo for unused files, exports, and dependencies |
| `pnpm --dir backend doctor` | Check config, database, widget keys, origins, and provider connectivity |
| `pnpm --dir backend ingest` | Re-index configured documentation sources into SQLite FTS5 |
| `pnpm --dir backend eval` | Run the retrieval and refusal evaluation benchmark |
| `pnpm --dir backend report` | Print analytics or gap summary in the terminal |

---

## Adding Apps & Documentation

Open **Dashboard -> Apps & settings -> Add app** to connect a product/site. SuppBot generates a public `pub_...` widget token and saves it to SQLite (`suppbot.db`) automatically.

- **In-app docs**: Upload or write `.md`, `.mdx`, or `.txt` docs in the onboarding modal or **Manage docs** tab.
- **Git docs**: Point a site to a Git repository (`repo`, `branch`, `dir`) to sync `.md`, `.mdx`, and `.txt` files in the background or via webhook.

---

## Embedding the Widget

Paste the `<script>` tag before `</body>` on any site:

```html
<script
  src="http://localhost:3001/widget.js?v=2.0.0"
  data-widget-token="pub_your_site_token"
  data-title="SuppBot Support"
  data-welcome="Hi! Ask me anything about SuppBot."
  data-options="Getting Started,Embed Widget,In-app & Git Docs,Human Handoff"
  data-primary-color="#2563eb"
  data-secondary-color="#f3f4f6"
  data-logo="/suppbot-logo.webp"
  data-position="bottom-right"
  data-offset-x="24px"
  data-offset-y="24px"
></script>
```

### Script Options

| Attribute | Description | Default |
|---|---|---|
| `data-widget-token` | Public site token from Dashboard -> Apps & settings (a random token is generated when the site is created) | - |
| `data-title` | Header title of the chat window | `Support Chat` |
| `data-welcome` | Welcome greeting message | `Hi! How can I help you today?` |
| `data-options` | Comma-separated quick-reply buttons | `Getting Started,Common Issues,Billing,Contact Support` |
| `data-primary-color` | Accent theme color | `#2563eb` |
| `data-secondary-color` | Chat window background color | `#f3f4f6` |
| `data-logo` | Custom logo URL for header and assistant avatar | `/suppbot-logo.webp` |
| `data-position` | Placement (`bottom-right`, `bottom-left`, `top-right`, `top-left`) | `bottom-right` |
| `data-offset-x` | Horizontal offset from viewport edge | `24px` |
| `data-offset-y` | Vertical offset from viewport edge | `24px` |
| `data-theme` | Theme (`auto`, `light`, `dark`) | `auto` |
| `data-language` | UI/answer language hint (e.g. `en`, `es`) | Browser |
| `data-page-context` | Send current page URL to assistant | `false` |
| `data-api-url` | Base URL of your SuppBot backend | Script origin |

---

## Human Handoff

Visitors can request a human handoff from the chat widget. Configure notifications in root `.env` or per site in the Dashboard:

- **Slack**: set `SLACK_WEBHOOK_URL` or `{ type: slack, webhookUrl: ... }`.
- **Discord**: set `DISCORD_WEBHOOK_URL` or `{ type: discord, webhookUrl: ... }`.

The widget only shows the handoff button when a channel is configured and handoff is enabled for the site. When "Require contact consent" is on (default), the form asks for a contact detail and a consent checkbox before sending.

---

## Deployment

### Self-hosted (Node or Docker)

```bash
pnpm --dir frontend build
pnpm --dir backend start
```

Or with Docker Compose (mounts `backend/docs` and persistent `suppbot-data` for `suppbot.db`):

```bash
docker compose up -d --build
```

- Set `NODE_ENV=production`, `BACKEND_PUBLIC_URL`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`, and at least one AI provider key in root `.env`. Set `IP_HASH_SALT` and `SESSION_SECRET` to long random values if you want explicit secrets instead of per-database generated ones.
- Set `TRUST_PROXY=1` only when the server sits behind one reverse proxy you control (or use the proxy hop count). Leave it unset for direct connections.
- Disable proxy buffering on `/chat/stream` for SSE (Express already sets `X-Accel-Buffering: no`).
- Widget endpoints reject requests that do not send an `Origin` header matching the site's allowlist (same-origin browser GETs may omit it). Server-to-server widget callers must set an allowed `Origin`. Admin login is separately rate-limited per IP.
- `GET /health` checks SQLite and startup model status; `GET /metrics` exposes authenticated Prometheus metrics.

### Landing-only Showcase (Vercel)

Deploy `frontend/` as a static site. Vercel sets `VERCEL=1` automatically (or set `PUBLIC_LANDING_ONLY=1`), which hides `/login` and `/dashboard` and redirects them to `/`. Optionally set `PUBLIC_SITE_URL`, `PUBLIC_SUPPBOT_API_URL`, `PUBLIC_SUPPBOT_WIDGET_TOKEN`, and `PUBLIC_UMAMI_WEBSITE_ID`.

---

## License

MIT. See [LICENSE](./LICENSE).

## More Docs

- [AGENTS.md](./AGENTS.md): Architecture map, theme rules, and engineering constraints.
- [CONTRIBUTING.md](./CONTRIBUTING.md): Development setup and PR checklist.