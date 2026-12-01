import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const dbUrl = process.env.DATABASE_URL || "file:./data/openautoseo.db";

if (dbUrl.startsWith("file:")) {
  const filePath = dbUrl.replace(/^file:/, "");
  const dir = path.dirname(
    path.resolve(/*turbopackIgnore: true*/ process.cwd(), filePath)
  );
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const client = createClient({
  url: dbUrl,
  authToken: process.env.DATABASE_AUTH_TOKEN,
});

export const db = drizzle(client, { schema });

let initialized = false;
let initPromise: Promise<void> | null = null;

export async function ensureDb() {
  if (initialized) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await client.executeMultiple(`
      CREATE TABLE IF NOT EXISTS settings (
        id TEXT PRIMARY KEY DEFAULT 'default',
        ai_provider TEXT NOT NULL DEFAULT 'gemini',
        ai_api_key TEXT NOT NULL DEFAULT '',
        ai_model TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
        image_mode TEXT NOT NULL DEFAULT 'svg',
        openai_image_key TEXT NOT NULL DEFAULT '',
        cron_secret TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sites (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        url TEXT NOT NULL UNIQUE,
        niche TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        target_audience TEXT NOT NULL DEFAULT '',
        brand_voice TEXT NOT NULL DEFAULT 'Authoritative, clear, practical, and helpful',
        custom_instructions TEXT NOT NULL DEFAULT '',
        competitor_domains TEXT NOT NULL DEFAULT '[]',
        language TEXT NOT NULL DEFAULT 'English',
        autopilot_enabled INTEGER NOT NULL DEFAULT 0,
        auto_publish INTEGER NOT NULL DEFAULT 0,
        cms_type TEXT NOT NULL DEFAULT 'none',
        cms_config TEXT NOT NULL DEFAULT '{}',
        last_crawled_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS site_pages (
        id TEXT PRIMARY KEY,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS keywords (
        id TEXT PRIMARY KEY,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT '',
        keyword TEXT NOT NULL,
        secondary_keywords TEXT NOT NULL DEFAULT '[]',
        rationale TEXT NOT NULL DEFAULT '',
        cluster TEXT NOT NULL DEFAULT 'General',
        intent TEXT NOT NULL DEFAULT 'informational',
        difficulty TEXT NOT NULL DEFAULT 'low',
        priority INTEGER NOT NULL DEFAULT 70,
        recommended_min_mentions INTEGER NOT NULL DEFAULT 4,
        recommended_max_mentions INTEGER NOT NULL DEFAULT 9,
        competitor_data TEXT NOT NULL DEFAULT '{}',
        scheduled_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        article_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY,
        site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        keyword_id TEXT,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        meta_description TEXT NOT NULL DEFAULT '',
        target_keyword TEXT NOT NULL DEFAULT '',
        secondary_keywords TEXT NOT NULL DEFAULT '[]',
        competitor_data TEXT NOT NULL DEFAULT '{}',
        tldr TEXT NOT NULL DEFAULT '',
        markdown TEXT NOT NULL,
        html TEXT NOT NULL DEFAULT '',
        faq_json TEXT NOT NULL DEFAULT '[]',
        json_ld TEXT NOT NULL DEFAULT '{}',
        cover_svg TEXT NOT NULL DEFAULT '',
        cover_image_url TEXT NOT NULL DEFAULT '',
        cover_image_alt TEXT NOT NULL DEFAULT '',
        cover_image_title TEXT NOT NULL DEFAULT '',
        cover_image_caption TEXT NOT NULL DEFAULT '',
        cover_image_filename TEXT NOT NULL DEFAULT '',
        internal_links_count INTEGER NOT NULL DEFAULT 0,
        word_count INTEGER NOT NULL DEFAULT 0,
        seo_score INTEGER NOT NULL DEFAULT 0,
        geo_score INTEGER NOT NULL DEFAULT 0,
        ai_detection_score INTEGER NOT NULL DEFAULT 0,
        score_breakdown TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'draft',
        published_url TEXT NOT NULL DEFAULT '',
        published_cms TEXT NOT NULL DEFAULT '',
        published_external_id TEXT NOT NULL DEFAULT '',
        published_at TEXT,
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS autopilot_runs (
        id TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL DEFAULT 'running',
        articles_generated INTEGER NOT NULL DEFAULT 0,
        articles_published INTEGER NOT NULL DEFAULT 0,
        log TEXT NOT NULL DEFAULT '[]'
      );
    `);

    try {
      await client.execute(
        `CREATE UNIQUE INDEX IF NOT EXISTS sites_url_unique ON sites (url)`
      );
    } catch {
      // Ignore if legacy duplicate rows already exist; API-level checks prevent new duplicates
    }

    try {
      await client.execute(
        `ALTER TABLE articles ADD COLUMN ai_detection_score INTEGER NOT NULL DEFAULT 0`
      );
    } catch {
      // Column already exists
    }

    try {
      await client.execute(
        `ALTER TABLE sites ADD COLUMN custom_instructions TEXT NOT NULL DEFAULT ''`
      );
    } catch {
      // Column already exists
    }

    for (const col of [
      "cover_image_alt",
      "cover_image_title",
      "cover_image_caption",
      "cover_image_filename",
    ]) {
      try {
        await client.execute(
          `ALTER TABLE articles ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`
        );
      } catch {
        // Column already exists
      }
    }

    const extraAlterStatements = [
      `ALTER TABLE sites ADD COLUMN competitor_domains TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE keywords ADD COLUMN title TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE keywords ADD COLUMN secondary_keywords TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE keywords ADD COLUMN rationale TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE keywords ADD COLUMN recommended_min_mentions INTEGER NOT NULL DEFAULT 4`,
      `ALTER TABLE keywords ADD COLUMN recommended_max_mentions INTEGER NOT NULL DEFAULT 9`,
      `ALTER TABLE keywords ADD COLUMN competitor_data TEXT NOT NULL DEFAULT '{}'`,
      `ALTER TABLE articles ADD COLUMN secondary_keywords TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE articles ADD COLUMN competitor_data TEXT NOT NULL DEFAULT '{}'`,
    ];
    for (const stmt of extraAlterStatements) {
      try {
        await client.execute(stmt);
      } catch {
        // Column already exists
      }
    }

    const existing = await db.query.settings.findFirst();
    if (!existing) {
      const now = new Date().toISOString();
      const envProvider =
        process.env.AI_PROVIDER ||
        (process.env.GROQ_API_KEY
          ? "groq"
          : process.env.GEMINI_API_KEY
            ? "gemini"
            : process.env.OPENAI_API_KEY
              ? "openai"
              : process.env.ANTHROPIC_API_KEY
                ? "anthropic"
                : process.env.OPENROUTER_API_KEY
                  ? "openrouter"
                  : "groq");

      const envKey =
        process.env.AI_API_KEY ||
        process.env.GROQ_API_KEY ||
        process.env.GEMINI_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.ANTHROPIC_API_KEY ||
        process.env.OPENROUTER_API_KEY ||
        "";

      const defaultModelByProvider: Record<string, string> = {
        gemini: "gemini-2.5-flash",
        groq: "openai/gpt-oss-120b",
        openai: "gpt-4o-mini",
        anthropic: "claude-3-5-sonnet-latest",
        openrouter: "google/gemini-2.5-flash",
      };

      await db.insert(schema.settings).values({
        id: "default",
        aiProvider: envProvider,
        aiApiKey: envKey,
        aiModel:
          process.env.AI_MODEL ||
          defaultModelByProvider[envProvider] ||
          "gemini-2.5-flash",
        imageMode: "svg",
        openaiImageKey: "",
        cronSecret:
          process.env.CRON_SECRET || crypto.randomBytes(16).toString("hex"),
        updatedAt: now,
      });
    }

    initialized = true;
  })();

  return initPromise;
}
