# Contributing to SuppBot v2.0.0

SuppBot has two parts: an Express + SQLite (`node:sqlite`) backend (`backend/`) with a zero-dependency Shadow-DOM widget (`backend/public/widget.js`), and an Astro + React + Tailwind frontend (`frontend/`).

## Development setup

```bash
cp .env.example .env          # add API keys at root
pnpm install
pnpm dev                      # frontend :4321 + backend :3001
```

Keyless local run:

```powershell
$env:SUPPBOT_FAKE_AI="1"; pnpm dev
```

## Before opening a pull request

```bash
pnpm check                    # builds frontend + runs backend tests + knip
npx knip                      # workspace-wide unused code/dependency check
```

- Scope every database query by `site_id` and add a cross-site test.
- Never weaken security defaults (default-deny `origins` or keeping secrets out of the widget).
- Follow the conventions in [AGENTS.md](./AGENTS.md) and update [README.md](./README.md) if setup, options, or behaviour change.
- Report security vulnerabilities privately to the repository maintainer rather than opening a public issue.
