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
  Wand2,
  Undo2,
  Upload,
  Image as ImageIcon,
  X,
  Radar,
} from "lucide-react";

interface CompetitorPageMetrics {
  url: string;
  domain: string;
  title: string;
  wordCount: number;
  keywordCount: number;
  keywordDensity: number;
  h2Count: number;
  h3Count: number;
  h2Headings: string[];
  hasTable: boolean;
  hasLists: boolean;
  hasFaq: boolean;
}

interface CompetitorBenchmark {
  keyword: string;
  source: "live_serp" | "custom_urls" | "ai_benchmark";
  fetchedAt: string;
  competitors: CompetitorPageMetrics[];
  summary: {
    avgWordCount: number;
    maxWordCount: number;
    avgKeywordCount: number;
    avgKeywordDensity: number;
    avgHeadings: number;
    recommendedWordCount: number;
    recommendedMinMentions: number;
    recommendedMaxMentions: number;
    commonTopics: string[];
    contentGaps: string[];
  };
}

interface KeywordUsageAnalysis {
  exactCount: number;
  densityPercent: number;
  safeMinMentions: number;
  safeMaxMentions: number;
  idealMentions: number;
  status: "under" | "optimal" | "stuffed";
  placements: {
    inTitle: boolean;
    inMeta: boolean;
    inFirst120Words: boolean;
    inHeadings: boolean;
    inSlug: boolean;
  };
  secondaryKeywordsFound: string[];
  secondaryKeywordsMissing: string[];
}

interface ArticleDetail {
  id: string;
  siteId: string;
  title: string;
  slug: string;
  metaDescription: string;
  targetKeyword: string;
  secondaryKeywords?: string;
  competitorData?: string;
  tldr: string;
  markdown: string;
  html: string;
  jsonLd: string;
  coverSvg: string;
  coverImageUrl: string;
  coverImageAlt: string;
  coverImageTitle: string;
  coverImageCaption: string;
  coverImageFilename: string;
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
  const [keywordUsage, setKeywordUsage] = useState<KeywordUsageAnalysis | null>(
    null
  );
  const [analyzingCompetitors, setAnalyzingCompetitors] = useState(false);
  const [customCompetitorUrls, setCustomCompetitorUrls] = useState("");
  const [tab, setTab] = useState<
    "preview" | "edit" | "audit" | "competitors" | "schema"
  >("preview");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingImageSeo, setSavingImageSeo] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [humanizing, setHumanizing] = useState(false);
  const [revising, setRevising] = useState(false);
  const [showImprove, setShowImprove] = useState(false);
  const [improvePrompt, setImprovePrompt] = useState("");
  const [previousSnapshot, setPreviousSnapshot] = useState<{
    title: string;
    slug: string;
    metaDescription: string;
    tldr: string;
    markdown: string;
  } | null>(null);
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
      if (json.keywordUsage) setKeywordUsage(json.keywordUsage);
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
        if (json.keywordUsage) setKeywordUsage(json.keywordUsage);
        setBanner({ type: "ok", text: "Saved & re-scored!" });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAnalyzeCompetitors = async () => {
    if (!article) return;
    setAnalyzingCompetitors(true);
    setBanner(null);
    try {
      const urls = customCompetitorUrls
        .split(/[\n,]/)
        .map((u) => u.trim())
        .filter(Boolean);
      const res = await fetch(`/api/articles/${article.id}/competitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competitorUrls: urls.length > 0 ? urls : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({
          type: "err",
          text: json.error || "Competitor comparison failed",
        });
      } else {
        setArticle(json.article);
        if (json.keywordUsage) setKeywordUsage(json.keywordUsage);
        setBanner({
          type: "ok",
          text: `Competitor analysis complete (${json.benchmark.competitors.length} pages crawled).`,
        });
      }
    } finally {
      setAnalyzingCompetitors(false);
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

  const handleRevise = async () => {
    if (!article || !improvePrompt.trim()) return;
    setRevising(true);
    setBanner(null);
    const snapshot = {
      title: article.title,
      slug: article.slug,
      metaDescription: article.metaDescription,
      tldr: article.tldr,
      markdown: article.markdown,
    };
    try {
      const res = await fetch(`/api/articles/${article.id}/revise`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions: improvePrompt.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Revision failed" });
      } else {
        setPreviousSnapshot(snapshot);
        setArticle(json.article);
        setImprovePrompt("");
        setBanner({
          type: "ok",
          text: `Applied your requirements & re-audited! (SEO ${json.article.seoScore}/100 • GEO ${json.article.geoScore}/100 • AI ${json.aiDetectionScore}%)`,
        });
      }
    } finally {
      setRevising(false);
    }
  };

  const handleUndoRevision = async () => {
    if (!article || !previousSnapshot) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(previousSnapshot),
      });
      const json = await res.json();
      if (res.ok) {
        setArticle(json.article);
        setPreviousSnapshot(null);
        setBanner({ type: "ok", text: "Reverted to previous version." });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleImageUpload = async (file: File) => {
    if (!article) return;
    setUploadingImage(true);
    setBanner(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (article.coverImageAlt) formData.append("alt", article.coverImageAlt);
      if (article.coverImageTitle)
        formData.append("title", article.coverImageTitle);
      if (article.coverImageCaption)
        formData.append("caption", article.coverImageCaption);
      if (article.coverImageFilename)
        formData.append("filename", article.coverImageFilename);

      const res = await fetch(`/api/articles/${article.id}/image`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Image upload failed" });
      } else {
        setArticle(json.article);
        setBanner({
          type: "ok",
          text: `Cover image uploaded (${json.article.coverImageFilename}) & JSON-LD updated!`,
        });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = async () => {
    if (!article) return;
    setUploadingImage(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/articles/${article.id}/image`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (res.ok) {
        setArticle(json.article);
        setBanner({ type: "ok", text: "Custom cover image removed." });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveImageSeo = async () => {
    if (!article) return;
    setSavingImageSeo(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coverImageUrl: article.coverImageUrl,
          coverImageAlt: article.coverImageAlt,
          coverImageTitle: article.coverImageTitle,
          coverImageCaption: article.coverImageCaption,
          coverImageFilename: article.coverImageFilename,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setArticle(json.article);
        setBanner({
          type: "ok",
          text: "Image SEO metadata saved & JSON-LD schema updated!",
        });
      }
    } finally {
      setSavingImageSeo(false);
    }
  };

  const handleAutoFillImageSeo = () => {
    if (!article) return;
    const ext =
      article.coverImageFilename?.match(/\.[a-z0-9]+$/i)?.[0] || ".webp";
    const baseSlug = (article.slug || "blog-cover").slice(0, 70);
    const alt = `${article.title}${
      article.targetKeyword &&
      !article.title.toLowerCase().includes(article.targetKeyword.toLowerCase())
        ? ` — ${article.targetKeyword}`
        : ""
    }`.slice(0, 125);
    setArticle({
      ...article,
      coverImageAlt: alt,
      coverImageTitle: article.title,
      coverImageFilename: `${baseSlug}${ext}`,
    });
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
keyword: "${art.targetKeyword.replace(/"/g, '\\"')}"${
    art.coverImageUrl
      ? `\ncoverImage: "${art.coverImageUrl.replace(/"/g, '\\"')}"\ncoverImageAlt: "${(art.coverImageAlt || art.title).replace(/"/g, '\\"')}"${
          art.coverImageCaption
            ? `\ncoverImageCaption: "${art.coverImageCaption.replace(/"/g, '\\"')}"`
            : ""
        }`
      : ""
  }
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
            onClick={() => setShowImprove((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              showImprove
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                : "border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5 text-emerald-400" />
            Improve with AI
          </button>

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
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            banner.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          <span>{banner.text}</span>
          {previousSnapshot && banner.type === "ok" && (
            <button
              onClick={handleUndoRevision}
              disabled={saving}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-400/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-medium text-emerald-200 shrink-0 cursor-pointer"
            >
              <Undo2 className="h-3 w-3" /> Undo
            </button>
          )}
        </div>
      )}

      {/* Improve with AI Panel */}
      {showImprove && (
        <div className="rounded-2xl border border-emerald-500/30 bg-[#111114] p-5 space-y-3 max-w-4xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Wand2 className="h-4 w-4 text-emerald-400" />
              Improve Article with Custom Requirements
            </div>
            {previousSnapshot && (
              <button
                onClick={handleUndoRevision}
                disabled={saving || revising}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" /> Undo Last Change
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            Describe what to add, change, or refine. The AI will apply your
            requirements while preserving internal links, tables, human tone,
            and SEO/GEO/AI audit checks.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {[
              "Add a real-world case study with concrete numbers",
              "Add a clear CTA section at the end",
              "Add a pricing & ROI comparison breakdown",
              "Make the intro punchier and more direct",
              "Add a practical step-by-step implementation checklist",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  setImprovePrompt((prev) =>
                    prev.trim() ? `${prev.trim()}\n- ${chip}` : chip
                  )
                }
                className="px-2.5 py-1 rounded-md border border-zinc-800 bg-zinc-900 hover:border-zinc-700 hover:text-zinc-100 text-[11px] text-zinc-400 cursor-pointer"
              >
                + {chip}
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            value={improvePrompt}
            onChange={(e) => setImprovePrompt(e.target.value)}
            placeholder="e.g., Add a section comparing freelance vs agency costs, mention our free 15-min audit CTA at the end, and replace generic examples with B2B SaaS ones..."
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setShowImprove(false)}
              className="px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-zinc-300 cursor-pointer"
            >
              Close
            </button>
            <button
              onClick={handleRevise}
              disabled={revising || !improvePrompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-xs cursor-pointer"
            >
              {revising ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              {revising ? "Applying & Auditing..." : "Apply Requirements"}
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-zinc-800">
        {(
          [
            { id: "preview", label: "Preview" },
            { id: "edit", label: "Edit Markdown" },
            { id: "audit", label: "SEO, GEO & AI Audit" },
            { id: "competitors", label: "Keywords & Competitors" },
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
          {/* Drag & Drop Cover Image + Image SEO Studio */}
          <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4 max-w-3xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <ImageIcon className="h-4 w-4 text-emerald-400" />
                Blog Cover Image &amp; Image SEO
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoFillImageSeo}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-[11px] font-medium text-zinc-300 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 text-emerald-400" />
                  Auto-Fill SEO
                </button>
                {article.coverImageUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    disabled={uploadingImage}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-medium text-rose-300 cursor-pointer"
                  >
                    <X className="h-3 w-3" /> Remove
                  </button>
                )}
              </div>
            </div>

            {/* Drag & Drop Zone */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) {
                  handleImageUpload(droppedFile);
                }
              }}
              className={`relative block rounded-xl border-2 border-dashed transition-colors overflow-hidden cursor-pointer ${
                dragActive
                  ? "border-emerald-400 bg-emerald-500/10"
                  : "border-zinc-700 hover:border-zinc-500 bg-zinc-950/60"
              }`}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleImageUpload(file);
                    e.target.value = "";
                  }
                }}
              />

              {article.coverImageUrl ? (
                <div className="relative group">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={article.coverImageUrl}
                    alt={article.coverImageAlt || article.title}
                    title={article.coverImageTitle || article.title}
                    className="w-full max-h-[380px] object-cover"
                  />
                  <div className="absolute inset-0 bg-zinc-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 text-zinc-100">
                    <Upload className="h-6 w-6 text-emerald-400" />
                    <span className="text-xs font-semibold">
                      Drop a new image or click to replace
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-10 px-6 flex flex-col items-center justify-center text-center gap-2">
                  {uploadingImage ? (
                    <Loader2 className="h-7 w-7 text-emerald-400 animate-spin" />
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                      <Upload className="h-5 w-5 text-emerald-400" />
                    </div>
                  )}
                  <div className="text-sm font-medium text-zinc-200">
                    {uploadingImage
                      ? "Uploading cover image..."
                      : "Drag & drop your blog cover image here"}
                  </div>
                  <div className="text-xs text-zinc-400">
                    or click to browse • PNG, JPG, WebP, AVIF (max 10 MB, ideal 1200×630)
                  </div>
                </div>
              )}
            </label>

            {article.coverImageCaption && article.coverImageUrl && (
              <p className="text-xs text-zinc-400 italic text-center -mt-2">
                {article.coverImageCaption}
              </p>
            )}

            {/* Image SEO Metadata Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-zinc-400">
                    Alt Text (SEO &amp; Accessibility)
                  </label>
                  <span
                    className={`text-[11px] font-mono ${
                      (article.coverImageAlt || "").trim().length >= 15 &&
                      (article.coverImageAlt || "").trim().length <= 135
                        ? "text-emerald-400"
                        : "text-amber-400"
                    }`}
                  >
                    {(article.coverImageAlt || "").trim().length}/125 chars
                  </span>
                </div>
                <input
                  value={article.coverImageAlt || ""}
                  onChange={(e) =>
                    setArticle({ ...article, coverImageAlt: e.target.value })
                  }
                  placeholder="Describe the image clearly and include your target keyword naturally..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Image Title Attribute
                </label>
                <input
                  value={article.coverImageTitle || ""}
                  onChange={(e) =>
                    setArticle({ ...article, coverImageTitle: e.target.value })
                  }
                  placeholder="SEO title for the image"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  SEO Filename (used on CMS upload)
                </label>
                <input
                  value={article.coverImageFilename || ""}
                  onChange={(e) =>
                    setArticle({
                      ...article,
                      coverImageFilename: e.target.value,
                    })
                  }
                  placeholder="keyword-rich-filename.webp"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 font-mono placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Caption (optional figcaption)
                </label>
                <input
                  value={article.coverImageCaption || ""}
                  onChange={(e) =>
                    setArticle({
                      ...article,
                      coverImageCaption: e.target.value,
                    })
                  }
                  placeholder="Short caption or credit under the image"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Or External Image URL
                </label>
                <input
                  value={article.coverImageUrl || ""}
                  onChange={(e) =>
                    setArticle({ ...article, coverImageUrl: e.target.value })
                  }
                  placeholder="https://... or /uploads/..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 font-mono placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-500">
                Synced with JSON-LD <code className="text-zinc-400">ImageObject</code>, MDX frontmatter, and Sanity/WordPress uploads.
              </span>
              <button
                type="button"
                onClick={handleSaveImageSeo}
                disabled={savingImageSeo}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-xs shrink-0 cursor-pointer"
              >
                {savingImageSeo ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Image SEO
              </button>
            </div>
          </div>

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

      {/* Keywords & Competitors Tab */}
      {tab === "competitors" && (() => {
        let comp: CompetitorBenchmark | null = null;
        try {
          const parsed = JSON.parse(article.competitorData || "{}");
          if (parsed && parsed.summary) comp = parsed as CompetitorBenchmark;
        } catch {
          comp = null;
        }
        const h2Count = (article.markdown.match(/^##\s+/gm) || []).length;
        const h3Count = (article.markdown.match(/^###\s+/gm) || []).length;
        const hasTable = /\|.+\|\n\|[\s\-:|]+\|/.test(article.markdown);
        const hasFaq = /##\s*(frequently asked questions|faq)/i.test(
          article.markdown
        );

        return (
          <div className="space-y-6 max-w-5xl">
            {/* Keyword Density & Anti-Stuffing Meter */}
            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Keyword Density &amp; Anti-Stuffing Monitor
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Target Keyword:{" "}
                    <span className="text-emerald-300 font-semibold">
                      {article.targetKeyword || "None"}
                    </span>
                  </p>
                </div>
                {keywordUsage && (
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      keywordUsage.status === "optimal"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : keywordUsage.status === "stuffed"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                    }`}
                  >
                    {keywordUsage.status === "optimal"
                      ? "Optimal Density (No Stuffing)"
                      : keywordUsage.status === "stuffed"
                        ? "Keyword Stuffed — Reduce Mentions!"
                        : "Under-Optimized — Add Mentions"}
                  </span>
                )}
              </div>

              {keywordUsage && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                      <div className="text-[11px] text-zinc-400">
                        Exact Mentions in Body
                      </div>
                      <div className="text-lg font-bold text-zinc-100 mt-0.5">
                        {keywordUsage.exactCount}×
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Safe range: {keywordUsage.safeMinMentions}–
                        {keywordUsage.safeMaxMentions}×
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                      <div className="text-[11px] text-zinc-400">
                        Keyword Density
                      </div>
                      <div
                        className={`text-lg font-bold mt-0.5 ${
                          keywordUsage.status === "optimal"
                            ? "text-emerald-400"
                            : keywordUsage.status === "stuffed"
                              ? "text-rose-400"
                              : "text-amber-400"
                        }`}
                      >
                        {keywordUsage.densityPercent}%
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Target: 0.5%–1.8% (max 2.2%)
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                      <div className="text-[11px] text-zinc-400">
                        Word Count
                      </div>
                      <div className="text-lg font-bold text-zinc-100 mt-0.5">
                        {article.wordCount.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {comp
                          ? `Comp avg: ${comp.summary.avgWordCount.toLocaleString()}`
                          : "Target: 1,400–2,000+"}
                      </div>
                    </div>
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3.5">
                      <div className="text-[11px] text-zinc-400">
                        LSI / Secondary Terms
                      </div>
                      <div className="text-lg font-bold text-zinc-100 mt-0.5">
                        {keywordUsage.secondaryKeywordsFound.length} /{" "}
                        {keywordUsage.secondaryKeywordsFound.length +
                          keywordUsage.secondaryKeywordsMissing.length}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        Semantic variety prevents stuffing
                      </div>
                    </div>
                  </div>

                  {/* Placement Checklist */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {[
                      { label: "In SEO Title", ok: keywordUsage.placements.inTitle },
                      {
                        label: "In Meta Description",
                        ok: keywordUsage.placements.inMeta,
                      },
                      {
                        label: "In First 120 Words",
                        ok: keywordUsage.placements.inFirst120Words,
                      },
                      {
                        label: "In H2 / H3 Heading",
                        ok: keywordUsage.placements.inHeadings,
                      },
                      { label: "In URL Slug", ok: keywordUsage.placements.inSlug },
                    ].map((p) => (
                      <span
                        key={p.label}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${
                          p.ok
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {p.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        {p.label}
                      </span>
                    ))}
                  </div>

                  {/* Secondary keywords */}
                  {(keywordUsage.secondaryKeywordsFound.length > 0 ||
                    keywordUsage.secondaryKeywordsMissing.length > 0) && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-xs font-medium text-zinc-400">
                        Secondary / LSI Keywords Coverage
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {keywordUsage.secondaryKeywordsFound.map((sk) => (
                          <span
                            key={sk}
                            className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-xs"
                          >
                            ✓ {sk}
                          </span>
                        ))}
                        {keywordUsage.secondaryKeywordsMissing.map((sk) => (
                          <span
                            key={sk}
                            className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 text-xs"
                          >
                            ○ {sk}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Competitor Comparison Section */}
            <div className="rounded-2xl border border-zinc-800 bg-[#111114] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-100 flex items-center gap-2">
                    <Radar className="h-4 w-4 text-indigo-400" />
                    Competitor Comparison (Your Blog vs. Top SERP)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Crawl top ranking pages for &ldquo;{article.targetKeyword}&rdquo;
                    or paste specific competitor URLs to benchmark length, keyword
                    stuffing, headings, and content gaps.
                  </p>
                </div>
                <button
                  onClick={handleAnalyzeCompetitors}
                  disabled={analyzingCompetitors}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-zinc-950 font-semibold text-xs shrink-0 cursor-pointer"
                >
                  {analyzingCompetitors ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Radar className="h-3.5 w-3.5" />
                  )}
                  {analyzingCompetitors
                    ? "Crawling Competitors..."
                    : comp
                      ? "Re-Run Competitor Scan"
                      : "Compare with Competitors"}
                </button>
              </div>

              <input
                type="text"
                value={customCompetitorUrls}
                onChange={(e) => setCustomCompetitorUrls(e.target.value)}
                placeholder="Optional: paste specific competitor article URLs (comma-separated), or leave blank for automatic SERP discovery"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
              />

              {comp ? (
                <div className="space-y-4">
                  <div className="overflow-x-auto rounded-xl border border-zinc-800">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-zinc-900/70 text-zinc-400">
                        <tr>
                          <th className="px-3.5 py-2.5">Page</th>
                          <th className="px-3.5 py-2.5">Words</th>
                          <th className="px-3.5 py-2.5">Keyword Count</th>
                          <th className="px-3.5 py-2.5">Density</th>
                          <th className="px-3.5 py-2.5">Headings</th>
                          <th className="px-3.5 py-2.5">Table / FAQ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70">
                        {/* Your Article Row */}
                        <tr className="bg-emerald-500/10 font-medium">
                          <td className="px-3.5 py-2.5 text-emerald-300">
                            ★ Your Article
                            <div className="text-[11px] text-zinc-300 font-normal line-clamp-1">
                              {article.title}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 text-zinc-100">
                            {article.wordCount.toLocaleString()}
                          </td>
                          <td className="px-3.5 py-2.5 text-zinc-100">
                            {keywordUsage?.exactCount ?? 0}×
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={
                                keywordUsage?.status === "stuffed"
                                  ? "text-rose-400 font-semibold"
                                  : keywordUsage?.status === "optimal"
                                    ? "text-emerald-300 font-semibold"
                                    : "text-amber-300 font-semibold"
                              }
                            >
                              {keywordUsage?.densityPercent ?? 0}%
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-zinc-100">
                            {h2Count} H2 · {h3Count} H3
                          </td>
                          <td className="px-3.5 py-2.5 text-zinc-200">
                            {hasTable ? "Table ✓" : "No table"} ·{" "}
                            {hasFaq ? "FAQ ✓" : "No FAQ"}
                          </td>
                        </tr>

                        {/* Competitor Average Row */}
                        <tr className="bg-zinc-900/50 text-indigo-200">
                          <td className="px-3.5 py-2.5 font-semibold">
                            Competitor Average (Target:{" "}
                            {comp.summary.recommendedWordCount.toLocaleString()}w,{" "}
                            {comp.summary.recommendedMinMentions}–
                            {comp.summary.recommendedMaxMentions}×)
                          </td>
                          <td className="px-3.5 py-2.5">
                            {comp.summary.avgWordCount.toLocaleString()}
                          </td>
                          <td className="px-3.5 py-2.5">
                            {comp.summary.avgKeywordCount}×
                          </td>
                          <td className="px-3.5 py-2.5">
                            {comp.summary.avgKeywordDensity}%
                          </td>
                          <td className="px-3.5 py-2.5">
                            ~{comp.summary.avgHeadings} total
                          </td>
                          <td className="px-3.5 py-2.5 text-zinc-400">
                            {comp.source === "live_serp"
                              ? "Live SERP"
                              : comp.source === "custom_urls"
                                ? "Custom URLs"
                                : "AI Benchmark"}
                          </td>
                        </tr>

                        {/* Individual Competitor Rows */}
                        {comp.competitors.map((c) => (
                          <tr key={c.url}>
                            <td className="px-3.5 py-2.5 max-w-[340px]">
                              <a
                                href={c.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-zinc-200 hover:text-emerald-300 font-medium line-clamp-1"
                              >
                                {c.title}
                              </a>
                              <div className="text-[10px] text-zinc-500">
                                {c.domain}
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 text-zinc-300">
                              {c.wordCount.toLocaleString()}
                            </td>
                            <td className="px-3.5 py-2.5 text-zinc-300">
                              {c.keywordCount}×
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span
                                className={
                                  c.keywordDensity > 2.2
                                    ? "text-rose-400 font-semibold"
                                    : "text-zinc-300"
                                }
                              >
                                {c.keywordDensity}%
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-zinc-300">
                              {c.h2Count} H2 · {c.h3Count} H3
                            </td>
                            <td className="px-3.5 py-2.5 text-zinc-400">
                              {c.hasTable ? "Table ✓" : "No table"} ·{" "}
                              {c.hasFaq ? "FAQ ✓" : "No FAQ"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {comp.summary.contentGaps.length > 0 && (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4 space-y-2">
                      <div className="text-xs font-semibold text-zinc-200">
                        Opportunities &amp; Content Gaps to Outrank Competitors
                      </div>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-zinc-400">
                        {comp.summary.contentGaps.map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {comp.summary.commonTopics.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-zinc-400">
                        Common Competitor H2 Headings
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {comp.summary.commonTopics.map((topic, i) => (
                          <span
                            key={i}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-xs text-zinc-400">
                  Click{" "}
                  <strong className="text-zinc-200">
                    Compare with Competitors
                  </strong>{" "}
                  above to crawl top-ranking pages and compare word count,
                  keyword stuffing, headings, and content gaps side-by-side.
                </div>
              )}
            </div>
          </div>
        );
      })()}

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

