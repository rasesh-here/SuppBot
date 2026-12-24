# SuppBot - Help & FAQ

## Getting Started

SuppBot is an open-source, self-hosted AI support chatbot (`v2.0.0`) built for product documentation sites. It answers visitor questions directly from your own documentation, cites the source section, refuses honestly when docs do not cover a question, and tracks missed questions as knowledge gaps.

To run SuppBot locally:
1. Copy `.env.example` to `.env` at the repository root and add your `GROQ_API_KEY` or `OPENAI_API_KEY` (plus a real `DASHBOARD_PASSWORD` for admin access; example placeholder values are ignored).
2. Run `pnpm install` and `pnpm dev`.
3. Open `http://localhost:4321` for the landing page and live widget demo, or `/dashboard` to manage apps, docs, and analytics.

SuppBot requires no external vector database. Search and retrieval run locally using SQLite FTS5 (BM25).

## Pricing & Open Source

SuppBot is free and open source under the MIT license to self-host on your own server. There are no per-seat fees, hosted lock-in, or chat volume tiers from SuppBot. You only supply your own AI provider API key (Groq, OpenAI, Anthropic, OpenRouter, Mistral, or Gemini).

If SuppBot saves your team time, you can star the repository on GitHub or support development on Ko-fi.

## Embedding the Widget

Add one `<script>` tag before `</body>` on any site: plain HTML, Vite (React, Vue, Svelte), Next.js, SvelteKit, Nuxt, Astro, or static pages:

```html
<script
  src="https://your-suppbot-server.com/widget.js?v=2.0.0"
  data-widget-token="pub_your_site_token"
  data-title="SuppBot Support"
></script>
```

Replace `pub_your_site_token` with the random token generated when the site was created (Dashboard > Apps & settings > Embed).

The widget mounts inside a Shadow DOM container so your site's CSS styles never conflict with the chat window. Deleting the `<script>` tag removes SuppBot cleanly with zero lock-in.

## Documentation Sources

SuppBot supports two documentation modes per site (accepting `.md`, `.mdx`, and `.txt` files):

- **In-app docs (`docsMode: in-app`)**: Write, upload, edit, or delete Markdown documents directly inside Dashboard > Manage docs. Updates index immediately for live search.
- **Git sync (`docsMode: git`)**: Point a site at a **public** Git repository (`repo`, `branch`, `dir`) to sync documentation files manually from the dashboard or automatically via GitHub/GitLab push webhooks. Private repositories are not supported yet.

Heading-aware chunking keeps section titles (`H1 > H2 > H3`) intact so every answer stays grounded in the exact matching section.

## Widget Customization & Options

You can customize the embedded widget per page using `data-*` attributes on the `<script>` tag or per-site defaults in Dashboard > Apps & settings:

- `data-widget-token`: Public site token authorizing widget requests.
- `data-title` & `data-welcome`: Header title and initial welcome message.
- `data-options`: Comma-separated quick-reply chips shown on first open.
- `data-primary-color` & `data-logo`: Accent brand color and custom header/avatar icon URL.
- `data-position`, `data-offset-x`, `data-offset-y`: Corner placement (`bottom-right`, `bottom-left`, `top-right`, `top-left`) and viewport offsets.
- `data-theme`: Appearance mode (`auto`, `light`, or `dark`).
- `data-language`: Optional language hint for the UI and responses.
- `data-page-context`: When `"true"`, passes the current page URL to help tailor answers.

## Human Handoff (Slack & Discord)

Human handoff is automatically shown in the widget only when a Slack or Discord webhook is configured (in root `.env` or per-site channels) and handoff is enabled for the site. When a visitor clicks "Talk to a human" or asks to speak with support, SuppBot opens a quick form with a contact field, a message, and a consent checkbox. With "Require contact consent" on (default), the contact detail and consent checkbox are required and the server rejects requests without them; turn it off to make contact optional. SuppBot forwards the message and recent chat history to your Slack or Discord channel. If the AI provider is rate-limited or down, SuppBot replies politely and sends a debounced alert to the same configured Slack or Discord webhook.

## Analytics & Knowledge Gaps

The SuppBot dashboard (`Overview`, `Questions`, `Gaps`, `Handoff`, `Health`) tracks answer rate, missed rate, p95 latency, token usage, visitor helpfulness votes, and handoff volume per site.

Unanswered or low-confidence questions are automatically grouped into Knowledge Gaps by frequency and recency. After you update your docs to cover a gap, SuppBot tracks whether the question stops appearing over a 7-day verification window.

## Security & Privacy

- **Strict origin allowlist**: Widget requests are rejected unless the `Origin` header matches the site's configured allowed origins in Dashboard > Apps & settings (`"*"` is rejected). Requests without an `Origin` header are rejected too, except same-origin browser GETs that carry Fetch Metadata `same-origin`. Server-to-server widget callers must send an allowed `Origin`.
- **Isolated sites**: Multiple products can run on one SuppBot server; each site has its own `pub_` token, origins, documents, rate limits, and analytics scope stored in SQLite (`suppbot.db`).
- **PII redaction on storage**: Emails, phone numbers, credit cards, and API keys are automatically masked before questions and answers are written to the SQLite analytics database (configurable per site). Messages are still sent directly to your configured AI provider to generate answers.
- **Prompt injection guard & honest refusal**: Suspicious prompt-injection inputs are blocked upfront, and out-of-scope questions receive a polite refusal instead of hallucinated answers.
- **No raw IP storage**: Analytics stores visitor IPs as a salted monthly cryptographic hash, and rate-limit buckets keep only a salted hash in memory. If `IP_HASH_SALT` is not set, SuppBot generates a random salt once and stores it in SQLite.

## Troubleshooting

### Widget returns 401 or 403 error
Verify that `data-widget-token` matches the random token shown in Dashboard > Apps & settings > Embed and that your website's exact origin (e.g. `http://localhost:4321` or `https://docs.example.com`) is listed under Allowed origins. Requests without an allowed `Origin` header are rejected.

### Bot refuses questions covered in my docs
Check Dashboard > Manage docs to confirm the document saved and indexed cleanly with `.md`, `.mdx`, or `.txt` format, and ensure sections have descriptive `## Headings`.

If you customize the refusal text, keep the phrase `"I don't have information"` (with a straight apostrophe) so SuppBot continues to detect unanswered questions accurately.

### Switching AI providers or models
Edit the site's AI provider and model name in Dashboard > Apps & settings (supports `groq`, `openai`, `anthropic`, `openrouter`, `mistral`, and `gemini`) and verify the matching API key (such as `GROQ_API_KEY` or `OPENAI_API_KEY`) is set in root `.env`.

## Contact & Links

- **GitHub Repository**: github.com/rasesh-here/suppbot
- **Support Development**: ko-fi.com/rasesh
- **Creator**: Rasesh Radadiya (raseshradadiya.com)
