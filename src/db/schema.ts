import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: text("id").primaryKey().default("default"),
  aiProvider: text("ai_provider").notNull().default("gemini"), // gemini | openai | anthropic | openrouter
  aiApiKey: text("ai_api_key").notNull().default(""),
  aiModel: text("ai_model").notNull().default("gemini-2.5-flash"),
  imageMode: text("image_mode").notNull().default("svg"), // svg | openai
  openaiImageKey: text("openai_image_key").notNull().default(""),
  cronSecret: text("cron_secret").notNull().default(""),
  updatedAt: text("updated_at").notNull(),
});

export const sites = sqliteTable("sites", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url").notNull().unique(),
  niche: text("niche").notNull().default(""),
  description: text("description").notNull().default(""),
  targetAudience: text("target_audience").notNull().default(""),
  brandVoice: text("brand_voice")
    .notNull()
    .default("Authoritative, clear, practical, and helpful"),
  customInstructions: text("custom_instructions").notNull().default(""),
  competitorDomains: text("competitor_domains").notNull().default("[]"), // JSON array of competitor domains/URLs
  language: text("language").notNull().default("English"),
  autopilotEnabled: integer("autopilot_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  autoPublish: integer("auto_publish", { mode: "boolean" })
    .notNull()
    .default(false),
  cmsType: text("cms_type").notNull().default("none"), // none | sanity | wordpress | webhook
  cmsConfig: text("cms_config").notNull().default("{}"), // JSON
  lastCrawledAt: text("last_crawled_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const sitePages = sqliteTable("site_pages", {
  id: text("id").primaryKey(),
  siteId: text("site_id")
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  title: text("title").notNull().default(""),
  summary: text("summary").notNull().default(""),
  createdAt: text("created_at").notNull(),
});

export const keywords = sqliteTable("keywords", {
  id: text("id").primaryKey(),
  siteId: text("site_id")
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  title: text("title").notNull().default(""),
  keyword: text("keyword").notNull(),
  secondaryKeywords: text("secondary_keywords").notNull().default("[]"), // JSON array
  rationale: text("rationale").notNull().default(""),
  cluster: text("cluster").notNull().default("General"),
  intent: text("intent").notNull().default("informational"), // informational | commercial | comparison | how-to
  difficulty: text("difficulty").notNull().default("low"), // low | medium | high
  priority: integer("priority").notNull().default(70),
  recommendedMinMentions: integer("recommended_min_mentions").notNull().default(4),
  recommendedMaxMentions: integer("recommended_max_mentions").notNull().default(9),
  competitorData: text("competitor_data").notNull().default("{}"), // JSON competitor benchmark
  scheduledDate: text("scheduled_date").notNull(), // YYYY-MM-DD
  status: text("status").notNull().default("queued"), // queued | generating | generated | published | failed
  articleId: text("article_id"),
  createdAt: text("created_at").notNull(),
});

export const articles = sqliteTable("articles", {
  id: text("id").primaryKey(),
  siteId: text("site_id")
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  keywordId: text("keyword_id"),
  title: text("title").notNull(),
  slug: text("slug").notNull(),
  metaDescription: text("meta_description").notNull().default(""),
  targetKeyword: text("target_keyword").notNull().default(""),
  secondaryKeywords: text("secondary_keywords").notNull().default("[]"), // JSON array
  competitorData: text("competitor_data").notNull().default("{}"), // JSON competitor comparison
  tldr: text("tldr").notNull().default(""),
  markdown: text("markdown").notNull(),
  html: text("html").notNull().default(""),
  faqJson: text("faq_json").notNull().default("[]"),
  jsonLd: text("json_ld").notNull().default("{}"),
  coverSvg: text("cover_svg").notNull().default(""),
  coverImageUrl: text("cover_image_url").notNull().default(""),
  coverImageAlt: text("cover_image_alt").notNull().default(""),
  coverImageTitle: text("cover_image_title").notNull().default(""),
  coverImageCaption: text("cover_image_caption").notNull().default(""),
  coverImageFilename: text("cover_image_filename").notNull().default(""),
  internalLinksCount: integer("internal_links_count").notNull().default(0),
  wordCount: integer("word_count").notNull().default(0),
  seoScore: integer("seo_score").notNull().default(0),
  geoScore: integer("geo_score").notNull().default(0),
  aiDetectionScore: integer("ai_detection_score").notNull().default(0),
  scoreBreakdown: text("score_breakdown").notNull().default("{}"),
  status: text("status").notNull().default("draft"), // draft | published | failed
  publishedUrl: text("published_url").notNull().default(""),
  publishedCms: text("published_cms").notNull().default(""),
  publishedExternalId: text("published_external_id").notNull().default(""),
  publishedAt: text("published_at"),
  errorMessage: text("error_message").notNull().default(""),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const autopilotRuns = sqliteTable("autopilot_runs", {
  id: text("id").primaryKey(),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at"),
  status: text("status").notNull().default("running"), // running | success | partial | failed
  articlesGenerated: integer("articles_generated").notNull().default(0),
  articlesPublished: integer("articles_published").notNull().default(0),
  log: text("log").notNull().default("[]"),
});

export type Settings = typeof settings.$inferSelect;
export type Site = typeof sites.$inferSelect;
export type SitePage = typeof sitePages.$inferSelect;
export type Keyword = typeof keywords.$inferSelect;
export type Article = typeof articles.$inferSelect;
export type AutopilotRun = typeof autopilotRuns.$inferSelect;

