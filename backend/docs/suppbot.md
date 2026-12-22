# SuppBot - Help & FAQ

## Getting Started

SuppBot is an open-source, self-hosted AI support chatbot (`v2.0.0`) built for product documentation sites. It answers visitor questions directly from your own documentation, cites the source section, refuses honestly when docs do not cover a question, and tracks missed questions as knowledge gaps.

To run SuppBot locally:
1. Copy `.env.example` to `.env` at the repository root and add your `GROQ_API_KEY` or `OPENAI_API_KEY` (plus `DASHBOARD_PASSWORD` for admin access).
2. Run `pnpm install` and `pnpm dev`.
3. Open `http://localhost:4321` for the landing page and live widget demo, or `/dashboard` to manage apps, docs, and analytics.

SuppBot requires no external vector database. Search and retrieval run locally using SQLite FTS5 (BM25).

## Pricing & Open Source

SuppBot is completely free and open source to self-host on your own server. There are no per-seat fees, hosted lock-in, or chat volume tiers from SuppBot. You only supply your own AI provider API key (Groq or OpenAI), with optional per-site daily spend limits configured in `suppbot.config.yaml`.

If SuppBot saves your team time, you can star the repository on GitHub or support development on Ko-fi.

## Embedding the Widget

Add one `<script>` tag before `</body>` on any site: plain HTML, Vite (React, Vue, Svelte), Next.js, SvelteKit, Nuxt, Astro, or static pages:

```html
<script
  src="https://your-suppbot-server.com/widget.js?v=2.0.0"
  data-widget-token="pub_suppbot_secretkey"
  data-title="SuppBot Support"
></script>
```

The widget mounts inside a Shadow DOM container so your site's CSS styles never conflict with the chat window. Deleting the `<script>` tag removes SuppBot cleanly with zero lock-in.

## Documentation Sources

SuppBot supports two documentation modes per site (accepting `.md`, `.mdx`, and `.txt` files):

- **In-app docs (`docsMode: in-app`)**: Write, upload, edit, or delete Markdown documents directly inside Dashboard > Manage docs. Updates index immediately for live search.
- **Git sync (`docsMode: git`)**: Point a site at a Git repository (`repo`, `branch`, `dir`) to sync documentation files automatically on startup, manually from the dashboard, or via GitHub/GitLab webhook push events.

Heading-aware chunking keeps section titles (`H1 > H2 > H3`) intact so every answer stays grounded in the exact matching section.

## Widget Customization & Options

You can customize the embedded widget per page using `data-*` attributes on the `<script>` tag or defaults in `suppbot.config.yaml`:

- `data-widget-token`: Public site token authorizing widget requests.
- `data-title` & `data-welcome`: Header title and initial welcome message.
- `data-options`: Comma-separated quick-reply chips shown on first open.
- `data-primary-color` & `data-logo`: Accent brand color and custom header/avatar icon URL.
- `data-position`, `data-offset-x`, `data-offset-y`: Corner placement (`bottom-right`, `bottom-left`, `top-right`, `top-left`) and viewport offsets.
- `data-theme`: Appearance mode (`auto`, `light`, or `dark`).
- `data-language`: Optional language hint for the UI and responses.
- `data-page-context`: When `"true"`, passes the current page URL to help tailor answers.

## Human Handoff (Slack & Discord)

When a visitor clicks "Talk to a human" or asks to speak with support, SuppBot opens a quick handoff form that captures their email or contact detail with explicit consent. SuppBot forwards the contact info, question summary, and recent chat history straight to your configured Slack or Discord webhook (`SLACK_WEBHOOK_URL` or `DISCORD_WEBHOOK_URL`).

## Analytics & Knowledge Gaps

The SuppBot dashboard (`Overview`, `Questions`, `Gaps`, `Handoff`) tracks answer rate, missed rate, p95 latency, visitor helpfulness votes, and handoff volume per site.

Unanswered or low-confidence questions are automatically grouped into Knowledge Gaps by frequency and recency. After you update your docs to cover a gap, SuppBot tracks whether the question stops appearing over a 7-day verification window.

## Security & Privacy

- **Strict origin allowlist**: Requests are rejected unless the browser `Origin` matches the site's configured `origins` list in `suppbot.config.yaml` (`"*"` is rejected).
- **Isolated sites**: Multiple products can run on one SuppBot server; each site has its own `pub_` token, origins, documents, budget limit, and analytics scope.
- **PII redaction**: Emails, phone numbers, credit cards, and API keys are automatically redacted before prompts are stored or sent to the AI provider (configurable per site).
- **Prompt injection guard & honest refusal**: Suspicious prompt-injection inputs are blocked upfront, and out-of-scope questions receive a polite refusal instead of hallucinated answers.
- **No raw IP storage**: Visitor IPs are only used as daily salted hashes for rate limiting.

## Troubleshooting

### Widget returns 401 or 403 error
Verify that `data-widget-token` matches a key under `sites[].keys` in `suppbot.config.yaml` and that your website's exact origin (e.g. `http://localhost:4321` or `https://docs.example.com`) is listed under `origins`.

### Bot refuses questions covered in my docs
Check Dashboard > Manage docs to confirm the document saved and indexed cleanly with `.md`, `.mdx`, or `.txt` format, and ensure sections have descriptive `## Headings`.

### Switching AI providers or models
Edit `sites[].model` in `backend/suppbot.config.yaml` (supports `groq` and `openai`) and verify the matching API key (`GROQ_API_KEY` or `OPENAI_API_KEY`) is set in `backend/.env`.

## Contact & Links

- **GitHub Repository**: github.com/rasesh-here/suppbot
- **Support Development**: ko-fi.com/rasesh
- **Creator**: Rasesh Radadiya (raseshradadiya.com)
