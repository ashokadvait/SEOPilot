"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Play,
  Globe,
  CalendarDays,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
  KeyRound,
  Zap,
} from "lucide-react";

interface DashboardData {
  hasApiKey: boolean;
  aiProvider: string;
  aiModel: string;
  stats: {
    totalSites: number;
    autopilotSites: number;
    queuedKeywords: number;
    totalArticles: number;
    publishedArticles: number;
    avgSeoScore: number;
    avgGeoScore: number;
    avgAiDetectionScore: number;
  };
  sites: Array<{
    id: string;
    name: string;
    url: string;
    cmsType: string;
    autopilotEnabled: boolean;
    autoPublish: boolean;
  }>;
  recentArticles: Array<{
    id: string;
    title: string;
    targetKeyword: string;
    wordCount: number;
    seoScore: number;
    geoScore: number;
    aiDetectionScore: number;
    status: string;
    publishedCms: string;
    createdAt: string;
  }>;
  recentRuns: Array<{
    id: string;
    startedAt: string;
    status: string;
    articlesGenerated: number;
    articlesPublished: number;
    log: string[];
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [runningAutopilot, setRunningAutopilot] = useState(false);
  const [runMessage, setRunMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/dashboard");
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Dashboard failed to load (${res.status}): ${text.slice(0, 140)}`);
      }
      const json = await res.json();
      setData(json);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Failed to load dashboard"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRunAutopilot = async (forceNextQueued: boolean) => {
    setRunningAutopilot(true);
    setRunMessage(null);
    try {
      const res = await fetch("/api/cron/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-openautoseo-ui": "1",
        },
        body: JSON.stringify({ forceNextQueued }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRunMessage(`Error: ${json.error || "Autopilot failed"}`);
      } else {
        setRunMessage(
          `Autopilot finished (${json.run.status}): generated ${json.run.articlesGenerated}, published ${json.run.articlesPublished}.`
        );
      }
      await load();
    } catch (err) {
      setRunMessage(
        err instanceof Error ? err.message : "Failed to run autopilot"
      );
    } finally {
      setRunningAutopilot(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-zinc-400 gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading OpenAutoSEO...
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200 space-y-3">
        <div className="font-semibold">Failed to load dashboard</div>
        <div className="text-xs text-rose-300/80">{loadError || "No data returned."}</div>
        <button
          onClick={() => {
            setLoading(true);
            load();
          }}
          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-medium text-rose-100 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const steps = [
    {
      done: data.hasApiKey,
      title: "1. Connect Free AI Key (BYOK)",
      desc: "Add a free Google Gemini or OpenRouter API key in Settings.",
      href: "/settings",
      cta: "Configure AI Key",
    },
    {
      done: data.stats.totalSites > 0,
      title: "2. Add & Crawl Your Site",
      desc: "Crawl your homepage & sitemap for brand voice + smart internal links.",
      href: "/sites",
      cta: "Add Site",
    },
    {
      done: data.stats.queuedKeywords > 0 || data.stats.totalArticles > 0,
      title: "3. Generate 30-Day Keyword Calendar",
      desc: "Auto-plan 30 SEO + AI-search (GEO) long-tail articles.",
      href: "/calendar",
      cta: "Open Calendar",
    },
    {
      done: data.stats.publishedArticles > 0,
      title: "4. Auto-Publish to Sanity / WordPress",
      desc: "Connect Sanity Free Tier, WordPress, or Webhook & enable Autopilot.",
      href: "/sites",
      cta: "Connect CMS",
    },
  ];

  const showOnboarding = !steps.every((s) => s.done);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            SEO & GEO Autopilot Dashboard
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Provider:{" "}
            <span className="text-zinc-200 font-medium uppercase">
              {data.aiProvider}
            </span>{" "}
            ({data.aiModel}) •{" "}
            {data.hasApiKey ? (
              <span className="text-emerald-400">API Key Active</span>
            ) : (
              <Link
                href="/settings"
                className="text-amber-400 underline underline-offset-2"
              >
                API Key Missing
              </Link>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => handleRunAutopilot(true)}
            disabled={runningAutopilot || !data.hasApiKey}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-950 font-semibold text-sm transition-colors cursor-pointer"
          >
            {runningAutopilot ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
            {runningAutopilot ? "Running Autopilot..." : "Run Autopilot Now"}
          </button>
        </div>
      </div>

      {runMessage && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <Zap className="h-4 w-4 text-emerald-400 shrink-0" />
          {runMessage}
        </div>
      )}

      {/* Onboarding Checklist */}
      {showOnboarding && (
        <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100 mb-4">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            Quick-Start Setup (0$ to Run)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {steps.map((s) => (
              <div
                key={s.title}
                className={`rounded-xl border p-4 flex flex-col justify-between ${
                  s.done
                    ? "border-emerald-500/25 bg-emerald-500/5"
                    : "border-zinc-800 bg-zinc-900/50"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    {s.done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-zinc-500 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-zinc-100">
                      {s.title}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
                {!s.done && (
                  <Link
                    href={s.href}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                  >
                    {s.cta}
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium mb-2">
            <span>Sites Tracked</span>
            <Globe className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="text-2xl font-bold text-zinc-50">
            {data.stats.totalSites}
          </div>
          <div className="text-xs text-emerald-400 mt-1">
            {data.stats.autopilotSites} on daily autopilot
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium mb-2">
            <span>Queued Keywords</span>
            <CalendarDays className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="text-2xl font-bold text-zinc-50">
            {data.stats.queuedKeywords}
          </div>
          <div className="text-xs text-zinc-400 mt-1">
            Scheduled in content calendar
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium mb-2">
            <span>Articles Created</span>
            <FileText className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="text-2xl font-bold text-zinc-50">
            {data.stats.totalArticles}
          </div>
          <div className="text-xs text-emerald-400 mt-1">
            {data.stats.publishedArticles} published to CMS
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-[#111114] p-5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium mb-2">
            <span>Avg SEO / GEO / AI</span>
            <Sparkles className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="text-2xl font-bold text-zinc-50">
            {data.stats.avgSeoScore}
            <span className="text-sm text-zinc-500 font-normal"> / </span>
            <span className="text-indigo-400">{data.stats.avgGeoScore}</span>
            <span className="text-sm text-zinc-500 font-normal"> / </span>
            <span
              className={
                data.stats.avgAiDetectionScore <= 20
                  ? "text-teal-400"
                  : data.stats.avgAiDetectionScore <= 45
                    ? "text-amber-400"
                    : "text-rose-400"
              }
            >
              {data.stats.avgAiDetectionScore}%
            </span>
          </div>
          <div className="text-xs text-zinc-400 mt-1">
            SEO, GEO &amp; AI detection risk
          </div>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Articles */}
        <div className="lg:col-span-2 rounded-2xl border border-zinc-800 bg-[#111114] overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">
              Recent Articles
            </h2>
            <Link
              href="/articles"
              className="text-xs text-emerald-400 hover:text-emerald-300"
            >
              View all →
            </Link>
          </div>

          {data.recentArticles.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-400">
              No articles generated yet. Add a site and generate your first
              SEO+GEO article from the{" "}
              <Link href="/calendar" className="text-emerald-400 underline">
                Content Calendar
              </Link>
              .
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/70">
              {data.recentArticles.map((art) => (
                <Link
                  key={art.id}
                  href={`/articles/${art.id}`}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-zinc-900/60 transition-colors"
                >
                  <div className="min-w-0 pr-4">
                    <div className="text-sm font-medium text-zinc-100 truncate">
                      {art.title}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5 flex items-center gap-2">
                      <span>{art.targetKeyword}</span>
                      <span>•</span>
                      <span>{art.wordCount.toLocaleString()} words</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/15 text-emerald-300">
                      SEO {art.seoScore}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-500/15 text-indigo-300">
                      GEO {art.geoScore}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        art.aiDetectionScore <= 20
                          ? "bg-teal-500/15 text-teal-300"
                          : art.aiDetectionScore <= 45
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      AI {art.aiDetectionScore}%
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium capitalize ${
                        art.status === "published"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      {art.status === "published"
                        ? art.publishedCms || "published"
                        : art.status}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Autopilot Runs */}
        <div className="rounded-2xl border border-zinc-800 bg-[#111114] overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">
              Autopilot Activity
            </h2>
            <Link
              href="/settings"
              className="text-xs text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1"
            >
              <KeyRound className="h-3 w-3" /> Cron Setup
            </Link>
          </div>
          {data.recentRuns.length === 0 ? (
            <div className="p-6 text-xs text-zinc-400 leading-relaxed">
              No autopilot runs yet. Enable Autopilot on a site and click{" "}
              <strong className="text-zinc-200">Run Autopilot Now</strong> or
              schedule the daily cron endpoint.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/70">
              {data.recentRuns.map((run) => (
                <div key={run.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded ${
                        run.status === "success"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : run.status === "partial"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {run.status}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {new Date(run.startedAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-300">
                    Generated: {run.articlesGenerated} • Published:{" "}
                    {run.articlesPublished}
                  </div>
                  {run.log.length > 0 && (
                    <div className="text-[11px] text-zinc-400 bg-zinc-950/70 rounded-lg p-2 space-y-0.5 max-h-28 overflow-y-auto font-mono">
                      {run.log.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
