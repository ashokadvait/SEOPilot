"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Send,
  Copy,
  Download,
  Save,
  Trash2,
  Loader2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Check,
  Sparkles,
} from "lucide-react";

interface ArticleDetail {
  id: string;
  siteId: string;
  title: string;
  slug: string;
  metaDescription: string;
  targetKeyword: string;
  tldr: string;
  markdown: string;
  html: string;
  jsonLd: string;
  coverSvg: string;
  internalLinksCount: number;
  wordCount: number;
  seoScore: number;
  geoScore: number;
  aiDetectionScore: number;
  scoreBreakdown: string;
  status: string;
  publishedUrl: string;
  publishedCms: string;
  errorMessage: string;
}

interface SiteMeta {
  id: string;
  name: string;
  cmsType: string;
}

interface ScoreCheck {
  label: string;
  passed: boolean;
  detail: string;
  category: "seo" | "geo" | "human";
}

export default function ArticleStudioPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [site, setSite] = useState<SiteMeta | null>(null);
  const [tab, setTab] = useState<"preview" | "edit" | "schema" | "audit">(
    "preview"
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [humanizing, setHumanizing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/articles/${params.id}`);
      if (!res.ok) return;
      const json = await res.json();
      setArticle(json.article);
      setSite(json.site);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!article) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: article.title,
          slug: article.slug,
          metaDescription: article.metaDescription,
          tldr: article.tldr,
          markdown: article.markdown,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setArticle(json.article);
        setBanner({ type: "ok", text: "Saved & re-scored!" });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleHumanize = async () => {
    if (!article) return;
    setHumanizing(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/articles/${article.id}/humanize`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Humanization failed" });
      } else {
        setArticle(json.article);
        setBanner({
          type: "ok",
          text: `Article humanized & audited! (AI Detection: ${json.aiDetectionScore}%)`,
        });
      }
    } finally {
      setHumanizing(false);
    }
  };

  const handlePublish = async () => {
    if (!article) return;
    setPublishing(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/articles/${article.id}/publish`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Publish failed" });
      } else {
        setBanner({
          type: "ok",
          text: `Published to ${json.result.cms.toUpperCase()} (${json.result.publishedUrl})`,
        });
        await load();
      }
    } finally {
      setPublishing(false);
    }
  };

  const buildMdx = (art: ArticleDetail) => `---
title: "${art.title.replace(/"/g, '\\"')}"
slug: "${art.slug}"
description: "${art.metaDescription.replace(/"/g, '\\"')}"
keyword: "${art.targetKeyword.replace(/"/g, '\\"')}"
---

> **TL;DR:** ${art.tldr}

${art.markdown}
`;

  const handleCopyMdx = async () => {
    if (!article) return;
    await navigator.clipboard.writeText(buildMdx(article));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMd = () => {
    if (!article) return;
    const blob = new Blob([buildMdx(article)], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${article.slug || "article"}.mdx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async () => {
    if (!article) return;
    if (!confirm("Delete this article permanently?")) return;
    await fetch(`/api/articles/${article.id}`, { method: "DELETE" });
    router.push("/articles");
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading article studio...
      </div>
    );
  }

  if (!article) {
    return <div className="text-zinc-400">Article not found.</div>;
  }

  let checks: ScoreCheck[] = [];
  try {
    checks = JSON.parse(article.scoreBreakdown || "[]");
  } catch {
    checks = [];
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <Link
            href="/articles"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Articles
          </Link>
          <h1 className="text-xl font-bold text-zinc-50 leading-snug">
            {article.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-zinc-400">
            <span>{article.wordCount.toLocaleString()} words</span>
            <span>•</span>
            <span>{article.internalLinksCount} internal links</span>
            <span>•</span>
            <span className="text-emerald-400 font-semibold">
              SEO {article.seoScore}/100
            </span>
            <span>•</span>
            <span className="text-indigo-400 font-semibold">
              GEO {article.geoScore}/100
            </span>
            <span>•</span>
            <span
              className={`font-semibold ${
                article.aiDetectionScore <= 20
                  ? "text-emerald-400"
                  : article.aiDetectionScore <= 45
                    ? "text-amber-400"
                    : "text-rose-400"
              }`}
            >
              AI {article.aiDetectionScore}%
            </span>
            {article.publishedUrl && (
              <>
                <span>•</span>
                <a
                  href={article.publishedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-300 underline inline-flex items-center gap-1"
                >
                  Published ({article.publishedCms})
                  <ExternalLink className="h-3 w-3" />
                </a>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleHumanize}
            disabled={humanizing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 disabled:opacity-50 text-xs font-medium text-violet-200 cursor-pointer"
          >
            {humanizing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-violet-300" />
            )}
            {humanizing ? "Humanizing..." : "Humanize"}
          </button>

          <button
            onClick={handleCopyMdx}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? "Copied MDX" : "Copy MDX"}
          </button>

          <button
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> .mdx
          </button>

          <button
            onClick={handlePublish}
            disabled={publishing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-xs cursor-pointer"
          >
            {publishing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {site && site.cmsType !== "none"
              ? `Publish to ${site.cmsType.toUpperCase()}`
              : "Publish to CMS"}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            banner.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-zinc-800">
        {(
          [
            { id: "preview", label: "Preview" },
            { id: "edit", label: "Edit Markdown" },
            { id: "audit", label: "SEO, GEO & AI Audit" },
            { id: "schema", label: "JSON-LD Schema" },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === t.id
                ? "border-emerald-400 text-emerald-300"
                : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Preview Tab */}
      {tab === "preview" && (
        <div className="space-y-6">
          {article.coverSvg && (
            <div
              className="rounded-2xl overflow-hidden border border-zinc-800 max-w-3xl"
              dangerouslySetInnerHTML={{ __html: article.coverSvg }}
            />
          )}

          {article.tldr && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 max-w-3xl">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-300 mb-1">
                Key Takeaway (AI Overview / GEO Summary)
              </div>
              <p className="text-sm text-zinc-200 leading-relaxed">
                {article.tldr}
              </p>
            </div>
          )}

          <div
            className="article-prose max-w-3xl"
            dangerouslySetInnerHTML={{ __html: article.html }}
          />
        </div>
      )}

      {/* Edit Tab */}
      {tab === "edit" && (
        <div className="space-y-4 max-w-4xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Title</label>
              <input
                value={article.title}
                onChange={(e) =>
                  setArticle({ ...article, title: e.target.value })
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Slug</label>
              <input
                value={article.slug}
                onChange={(e) =>
                  setArticle({ ...article, slug: e.target.value })
                }
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Meta Description
            </label>
            <input
              value={article.metaDescription}
              onChange={(e) =>
                setArticle({ ...article, metaDescription: e.target.value })
              }
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              TL;DR Direct Answer
            </label>
            <textarea
              rows={2}
              value={article.tldr}
              onChange={(e) =>
                setArticle({ ...article, tldr: e.target.value })
              }
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">
              Markdown Body
            </label>
            <textarea
              rows={20}
              value={article.markdown}
              onChange={(e) =>
                setArticle({ ...article, markdown: e.target.value })
              }
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-4 text-sm text-zinc-100 font-mono leading-relaxed"
            />
          </div>
          <div className="flex items-center justify-between">
            <button
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Article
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
              Save & Re-Score
            </button>
          </div>
        </div>
      )}

      {/* SEO, GEO & AI Audit Tab */}
      {tab === "audit" && (
        <div className="space-y-4 max-w-4xl">
          {checks.some((c) => !c.passed) && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
              <div className="text-xs text-amber-200">
                {checks.filter((c) => !c.passed).length} checklist item(s) need
                attention. Run Auto-Fix &amp; Humanize to repair all failing
                checks automatically.
              </div>
              <button
                onClick={handleHumanize}
                disabled={humanizing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-zinc-950 font-semibold text-xs shrink-0 cursor-pointer"
              >
                {humanizing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {humanizing ? "Fixing & Humanizing..." : "Auto-Fix & Humanize"}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(["seo", "geo", "human"] as const)
              .filter(
                (cat) =>
                  cat !== "human" || checks.some((c) => c.category === "human")
              )
              .map((cat) => {
                const catChecks = checks.filter((c) => c.category === cat);
                const badgeText =
                  cat === "seo"
                    ? `${article.seoScore}/100`
                    : cat === "geo"
                      ? `${article.geoScore}/100`
                      : `AI ${article.aiDetectionScore}%`;
                const badgeColor =
                  cat === "human"
                    ? article.aiDetectionScore <= 20
                      ? "text-emerald-400"
                      : article.aiDetectionScore <= 45
                        ? "text-amber-400"
                        : "text-rose-400"
                    : "text-emerald-400";
                return (
                  <div
                    key={cat}
                    className={`rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-3 ${
                      cat === "human" ? "md:col-span-2" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-zinc-100 uppercase">
                        {cat === "seo"
                          ? "Google SEO Checklist"
                          : cat === "geo"
                            ? "AI Search (GEO) Checklist"
                            : "AI Detection & Humanization Checklist"}
                      </h3>
                      <span className={`text-sm font-bold ${badgeColor}`}>
                        {badgeText}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {catChecks.map((c) => (
                        <div
                          key={c.label}
                          className="flex items-start justify-between gap-3 text-xs border-t border-zinc-800/70 pt-2.5"
                        >
                          <div className="flex items-center gap-2">
                            {c.passed ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="h-4 w-4 text-amber-400 shrink-0" />
                            )}
                            <span className="text-zinc-200">{c.label}</span>
                          </div>
                          <span
                            className="text-zinc-400 text-right max-w-[55%] truncate"
                            title={c.detail}
                          >
                            {c.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Schema Tab */}
      {tab === "schema" && (
        <div className="max-w-4xl space-y-3">
          <p className="text-xs text-zinc-400">
            Embed this inside a{" "}
            <code className="text-emerald-300">
              &lt;script type=&quot;application/ld+json&quot;&gt;
            </code>{" "}
            tag for Google Rich Results and AI search engine structured entity
            understanding.
          </p>
          <pre className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-xs text-emerald-300 font-mono overflow-x-auto">
            {article.jsonLd}
          </pre>
        </div>
      )}
    </div>
  );
}

