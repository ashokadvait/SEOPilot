# OpenAutoSEO

A **100% free, open-source, self-hostable** recreation of AutoSEO (automated SEO & AI-search / GEO blogging autopilot).

## Zero-Cost Stack
- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS
- **Database:** Local SQLite (`@libsql/client` + Drizzle ORM) — works out of the box with zero setup, or point `DATABASE_URL` to a free Turso database for cloud hosting.
- **AI (BYOK):** Plug in a free **Google Gemini** (`aistudio.google.com/apikey`) or **OpenRouter** (`:free` models) API key — also supports **OpenAI** and **Anthropic**.
- **CMS Auto-Publishing:**
  - **Sanity CMS (Free Forever tier)** — automatic Markdown → Portable Text conversion + SVG cover upload to Sanity Assets.
  - **WordPress** — REST API with Application Password.
  - **Webhook / Custom API** — HMAC-signed JSON payload (works with Ghost, Webflow, Next.js, Make, n8n).
  - **MDX / Markdown** — one-click copy or download with frontmatter.
- **Covers & Schema:** Built-in 1200×630 SVG cover generator (\$0 cost) + automatic `Article` and `FAQPage` JSON-LD schema.

## Quick Start

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000`:
1. Go to **Settings (BYOK)** and paste a free Gemini or OpenRouter API key.
2. Go to **Sites & CMS** and add your website URL to crawl your sitemap & internal pages.
3. Connect **Sanity CMS** (or WordPress / Webhook) and toggle **Daily Autopilot**.
4. Go to **Content Calendar** → click **Generate 30-Day Plan** → click **Write Now** on any keyword (or let `/api/cron/run` publish 1 article/day automatically).
