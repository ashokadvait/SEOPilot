"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Save,
  RefreshCw,
  Trash2,
  Loader2,
  CheckCircle2,
  Link2,
  Zap,
  Sparkles,
} from "lucide-react";

interface SiteDetail {
  id: string;
  name: string;
  url: string;
  niche: string;
  description: string;
  targetAudience: string;
  brandVoice: string;
  customInstructions: string;
  competitorDomains: string[];
  language: string;
  autopilotEnabled: boolean;
  autoPublish: boolean;
  cmsType: "none" | "sanity" | "wordpress" | "webhook";
  cmsConfig: Record<string, unknown>;
  lastCrawledAt: string | null;
}

interface SitePageItem {
  id: string;
  url: string;
  title: string;
}

export default function SiteDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [site, setSite] = useState<SiteDetail | null>(null);
  const [pages, setPages] = useState<SitePageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [crawling, setCrawling] = useState(false);
  const [testingCms, setTestingCms] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/sites/${params.id}`);
      if (!res.ok) return;
      const json = await res.json();
      setSite(json.site);
      setPages(json.pages || []);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!site) return;
    setSaving(true);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/sites/${site.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(site),
      });
      if (res.ok) {
        setSavedMsg("Site & CMS settings saved!");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRecrawl = async () => {
    if (!site) return;
    setCrawling(true);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/sites/${site.id}/crawl`, {
        method: "POST",
      });
      const json = await res.json();
      if (res.ok) {
        setSavedMsg(`Re-crawled site: discovered ${json.pagesCount} internal pages.`);
        await load();
      }
    } finally {
      setCrawling(false);
    }
  };

  const handleTestCms = async () => {
    if (!site) return;
    setTestingCms(true);
    setSavedMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/cms/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cmsType: site.cmsType,
          cmsConfig: site.cmsConfig,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setSavedMsg(json.message);
      } else {
        setErrorMsg(json.error || "CMS connection test failed");
      }
    } finally {
      setTestingCms(false);
    }
  };

  const handleDelete = async () => {
    if (!site) return;
    if (!confirm(`Delete "${site.name}" and all its keywords and articles?`))
      return;
    await fetch(`/api/sites/${site.id}`, { method: "DELETE" });
    router.push("/sites");
  };

  const updateCmsField = (key: string, value: unknown) => {
    if (!site) return;
    setSite({
      ...site,
      cmsConfig: { ...site.cmsConfig, [key]: value },
    });
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading site...
      </div>
    );
  }

  if (!site) {
    return <div className="text-zinc-400">Site not found.</div>;
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/sites"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Sites
          </Link>
          <h1 className="text-2xl font-bold text-zinc-50">{site.name}</h1>
          <p className="text-sm text-zinc-400">{site.url}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleRecrawl}
            disabled={crawling}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${crawling ? "animate-spin" : ""}`}
            />
            {crawling ? "Crawling..." : "Re-crawl Pages"}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Changes
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {savedMsg}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Brand Brain */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          Brand Brain & SEO Profile
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Site / Brand Name
            </label>
            <input
              value={site.name}
              onChange={(e) => setSite({ ...site, name: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Language
            </label>
            <input
              value={site.language}
              onChange={(e) => setSite({ ...site, language: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Niche / Core Topics
            </label>
            <input
              value={site.niche}
              onChange={(e) => setSite({ ...site, niche: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Site Description
            </label>
            <textarea
              rows={2}
              value={site.description}
              onChange={(e) =>
                setSite({ ...site, description: e.target.value })
              }
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Target Audience
            </label>
            <input
              value={site.targetAudience}
              onChange={(e) =>
                setSite({ ...site, targetAudience: e.target.value })
              }
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Brand Voice & Tone
            </label>
            <input
              value={site.brandVoice}
              onChange={(e) => setSite({ ...site, brandVoice: e.target.value })}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Default Blog Requirements / Editorial Rules (applied to every generated article)
            </label>
            <textarea
              rows={3}
              value={site.customInstructions || ""}
              onChange={(e) =>
                setSite({ ...site, customInstructions: e.target.value })
              }
              placeholder="e.g., Always include a soft CTA to our free SEO audit at the end, cite real B2B SaaS metrics, avoid mentioning competitors by name..."
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Tracked Competitor Domains (comma-separated, used for keyword planning &amp; SERP comparison)
            </label>
            <input
              value={(site.competitorDomains || []).join(", ")}
              onChange={(e) =>
                setSite({
                  ...site,
                  competitorDomains: e.target.value
                    .split(",")
                    .map((d) => d.trim())
                    .filter(Boolean),
                })
              }
              placeholder="e.g., ahrefs.com, semrush.com, backlinko.com"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
          </div>
        </div>
      </section>

      {/* Autopilot & CMS Publisher */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Zap className="h-4 w-4 text-emerald-400" />
          Autopilot & CMS Auto-Publishing
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={site.autopilotEnabled}
              onChange={(e) =>
                setSite({ ...site, autopilotEnabled: e.target.checked })
              }
              className="mt-0.5 accent-emerald-500 h-4 w-4"
            />
            <div>
              <div className="text-sm font-medium text-zinc-100">
                Enable Daily Autopilot
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">
                Automatically writes 1 scheduled article per day when the cron
                runs.
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={site.autoPublish}
              onChange={(e) =>
                setSite({ ...site, autoPublish: e.target.checked })
              }
              className="mt-0.5 accent-emerald-500 h-4 w-4"
            />
            <div>
              <div className="text-sm font-medium text-zinc-100">
                Auto-Publish Generated Articles
              </div>
              <div className="text-xs text-zinc-400 mt-0.5">
                Push directly to your connected CMS right after generation.
              </div>
            </div>
          </label>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-2">
            CMS Integration
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(
              [
                { id: "sanity", label: "Sanity CMS (Free)" },
                { id: "wordpress", label: "WordPress" },
                { id: "webhook", label: "Webhook / API" },
                { id: "none", label: "Manual Export" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSite({ ...site, cmsType: opt.id })}
                className={`px-3.5 py-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  site.cmsType === opt.id
                    ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sanity Config */}
        {site.cmsType === "sanity" && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5 space-y-4">
            <div className="text-xs text-emerald-200">
              <strong>Sanity Free Forever Tier:</strong> Create a free project
              at <span className="underline">sanity.io/manage</span> → API →
              Tokens → Add API Token with <strong>Editor</strong> permissions.
              OpenAutoSEO automatically uploads the SVG cover image and converts
              Markdown to Sanity Portable Text!
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Sanity Project ID *
                </label>
                <input
                  placeholder="e.g. abc123xy"
                  value={String(site.cmsConfig.projectId || "")}
                  onChange={(e) => updateCmsField("projectId", e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Dataset *
                </label>
                <input
                  placeholder="production"
                  value={String(site.cmsConfig.dataset || "production")}
                  onChange={(e) => updateCmsField("dataset", e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">
                  API Token (Editor) *
                </label>
                <input
                  type="password"
                  placeholder="sk..."
                  value={String(site.cmsConfig.apiToken || "")}
                  onChange={(e) => updateCmsField("apiToken", e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Document Type
                </label>
                <input
                  placeholder="post"
                  value={String(site.cmsConfig.documentType || "post")}
                  onChange={(e) =>
                    updateCmsField("documentType", e.target.value)
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Body Field & Format
                </label>
                <div className="flex gap-2">
                  <input
                    placeholder="body"
                    value={String(site.cmsConfig.bodyField || "body")}
                    onChange={(e) =>
                      updateCmsField("bodyField", e.target.value)
                    }
                    className="w-1/2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  />
                  <select
                    value={String(site.cmsConfig.bodyFormat || "portableText")}
                    onChange={(e) =>
                      updateCmsField("bodyFormat", e.target.value)
                    }
                    className="w-1/2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                  >
                    <option value="portableText">Portable Text</option>
                    <option value="markdown">Raw Markdown</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Public Blog Base URL
                </label>
                <input
                  placeholder={`${site.url}/blog`}
                  value={String(site.cmsConfig.blogBaseUrl || "")}
                  onChange={(e) =>
                    updateCmsField("blogBaseUrl", e.target.value)
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <label className="flex items-center gap-2.5 pt-5 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={site.cmsConfig.publishDirectly !== false}
                  onChange={(e) =>
                    updateCmsField("publishDirectly", e.target.checked)
                  }
                  className="accent-emerald-500 h-4 w-4"
                />
                Publish live immediately (uncheck to save as Sanity Draft)
              </label>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={handleTestCms}
                disabled={testingCms}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-200 cursor-pointer"
              >
                {testingCms ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {testingCms ? "Testing Sanity..." : "Test Sanity Connection"}
              </button>
            </div>
          </div>
        )}

        {/* WordPress Config */}
        {site.cmsType === "wordpress" && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">
                WordPress Site URL *
              </label>
              <input
                placeholder={site.url}
                value={String(site.cmsConfig.siteUrl || site.url)}
                onChange={(e) => updateCmsField("siteUrl", e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                WordPress Username *
              </label>
              <input
                value={String(site.cmsConfig.username || "")}
                onChange={(e) => updateCmsField("username", e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Application Password *
              </label>
              <input
                type="password"
                value={String(site.cmsConfig.appPassword || "")}
                onChange={(e) => updateCmsField("appPassword", e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Post Status
              </label>
              <select
                value={String(site.cmsConfig.status || "publish")}
                onChange={(e) => updateCmsField("status", e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="publish">Publish Immediately</option>
                <option value="draft">Save as Draft</option>
              </select>
            </div>
          </div>
        )}

        {/* Webhook Config */}
        {site.cmsType === "webhook" && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">
                Webhook POST URL *
              </label>
              <input
                placeholder="https://yourapp.com/api/receive-article"
                value={String(site.cmsConfig.url || "")}
                onChange={(e) => updateCmsField("url", e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-zinc-400 mb-1">
                Optional HMAC Signing Secret (sent as X-OpenAutoSEO-Signature)
              </label>
              <input
                type="password"
                value={String(site.cmsConfig.secret || "")}
                onChange={(e) => updateCmsField("secret", e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              />
            </div>
          </div>
        )}
      </section>

      {/* Crawled Internal Links */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Link2 className="h-4 w-4 text-emerald-400" />
            Smart Internal Link Inventory ({pages.length} pages crawled)
          </div>
          <span className="text-xs text-zinc-500">
            Automatically woven into generated articles
          </span>
        </div>

        {pages.length === 0 ? (
          <p className="text-xs text-zinc-400">
            No internal pages crawled yet. Click &ldquo;Re-crawl Pages&rdquo; to
            scan your homepage and sitemap.xml.
          </p>
        ) : (
          <div className="max-h-60 overflow-y-auto divide-y divide-zinc-800/60 border border-zinc-800 rounded-xl">
            {pages.map((p) => (
              <div
                key={p.id}
                className="px-3.5 py-2 flex items-center justify-between gap-4 text-xs"
              >
                <span className="text-zinc-200 font-medium truncate">
                  {p.title || p.url}
                </span>
                <span className="text-zinc-500 font-mono truncate max-w-xs">
                  {p.url}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <div className="flex justify-end">
        <button
          onClick={handleDelete}
          className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete Site
        </button>
      </div>
    </div>
  );
}

