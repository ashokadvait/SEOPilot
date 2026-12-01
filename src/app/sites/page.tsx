"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Globe,
  Plus,
  Loader2,
  ArrowRight,
  Zap,
  FileText,
  CalendarDays,
  Link2,
  Trash2,
} from "lucide-react";

interface SiteItem {
  id: string;
  name: string;
  url: string;
  niche: string;
  cmsType: string;
  autopilotEnabled: boolean;
  autoPublish: boolean;
  stats: {
    pagesCount: number;
    queuedKeywords: number;
    totalArticles: number;
    publishedArticles: number;
  };
}

export default function SitesPage() {
  const router = useRouter();
  const [sites, setSites] = useState<SiteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [existingSiteId, setExistingSiteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/sites");
      const json = await res.json();
      setSites(json.sites || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setCreating(true);
    setError(null);
    setExistingSiteId(null);
    try {
      const res = await fetch("/api/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not analyze site");
        if (json.existingSiteId) {
          setExistingSiteId(json.existingSiteId);
        }
      } else {
        setUrl("");
        router.push(`/sites/${json.site.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add site");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteSite = async (site: SiteItem) => {
    if (
      !confirm(
        `Delete "${site.name}" and all its crawled pages, keywords, and articles?`
      )
    ) {
      return;
    }
    setDeletingId(site.id);
    setError(null);
    setExistingSiteId(null);
    try {
      const res = await fetch(`/api/sites/${site.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error || "Failed to delete site");
      } else {
        setSites((prev) => prev.filter((s) => s.id !== site.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete site");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Sites & CMS Connections
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Add any website to crawl its pages for smart internal linking, set its
          brand voice, and connect Sanity, WordPress, or a Webhook.
        </p>
      </div>

      {/* Add Site Form */}
      <form
        onSubmit={handleAddSite}
        className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-3"
      >
        <div className="text-sm font-semibold text-zinc-100">
          Add & Auto-Crawl a Website
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) {
                setError(null);
                setExistingSiteId(null);
              }
            }}
            placeholder="https://yourwebsite.com"
            className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={creating || !url.trim()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
          >
            {creating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Crawling & Analyzing...
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Add Site
              </>
            )}
          </button>
        </div>
        {error && (
          <p className="text-xs text-rose-400">
            {error}
            {existingSiteId && (
              <>
                {" "}
                <Link
                  href={`/sites/${existingSiteId}`}
                  className="underline text-emerald-400 hover:text-emerald-300"
                >
                  Open existing site →
                </Link>
              </>
            )}
          </p>
        )}
      </form>

      {/* Sites Grid */}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading sites...
        </div>
      ) : sites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 p-12 text-center text-sm text-zinc-400">
          No sites added yet. Paste your website URL above to crawl your sitemap
          and set up your brand brain.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sites.map((site) => (
            <div
              key={site.id}
              className="group rounded-2xl border border-zinc-800 bg-[#111114] hover:border-zinc-700 p-5 transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={`/sites/${site.id}`}
                    className="flex items-center gap-2.5 min-w-0 flex-1"
                  >
                    <div className="h-9 w-9 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400 shrink-0">
                      <Globe className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-zinc-100 group-hover:text-emerald-300 transition-colors truncate">
                        {site.name}
                      </div>
                      <div className="text-xs text-zinc-400 truncate">
                        {site.url}
                      </div>
                    </div>
                  </Link>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDeleteSite(site)}
                      disabled={deletingId === site.id}
                      title="Delete site"
                      aria-label={`Delete ${site.name}`}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {deletingId === site.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                    <Link
                      href={`/sites/${site.id}`}
                      aria-label={`Open ${site.name}`}
                      className="p-1.5 rounded-lg text-zinc-600 group-hover:text-emerald-400 transition-colors"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>

                {site.niche && (
                  <Link href={`/sites/${site.id}`} className="block">
                    <p className="text-xs text-zinc-400 mt-3 line-clamp-2">
                      {site.niche}
                    </p>
                  </Link>
                )}
              </div>

              <Link href={`/sites/${site.id}`} className="space-y-3 block">
                <div className="flex flex-wrap gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                      site.autopilotEnabled
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    <Zap className="h-3 w-3" />
                    {site.autopilotEnabled ? "Autopilot ON" : "Autopilot OFF"}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-500/15 text-indigo-300 uppercase">
                    CMS: {site.cmsType}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-zinc-800/80 text-xs text-zinc-400">
                  <div className="flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-zinc-500" />
                    {site.stats.pagesCount} pages
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 text-zinc-500" />
                    {site.stats.queuedKeywords} queued
                  </div>
                  <div className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-zinc-500" />
                    {site.stats.totalArticles} articles
                  </div>
                </div>
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

