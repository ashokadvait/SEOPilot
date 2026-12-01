"use client";

import { Fragment, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Sparkles,
  Plus,
  Loader2,
  Trash2,
  Wand2,
  ExternalLink,
  Radar,
  ShieldAlert,
  CheckCircle2,
  Pencil,
  Check,
  X,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface SiteOption {
  id: string;
  name: string;
  url: string;
}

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

interface KeywordItem {
  id: string;
  siteId: string;
  title: string;
  keyword: string;
  secondaryKeywords: string;
  rationale: string;
  cluster: string;
  intent: string;
  difficulty: string;
  priority: number;
  recommendedMinMentions: number;
  recommendedMaxMentions: number;
  competitorData: string;
  scheduledDate: string;
  status: string;
  articleId: string | null;
}

interface DuplicateCheckState {
  isDuplicate: boolean;
  reason: string;
  matchedText?: string;
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function CalendarPage() {
  const router = useRouter();
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>("");
  const [keywords, setKeywords] = useState<KeywordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [focusTopic, setFocusTopic] = useState("");
  const [generatingKwId, setGeneratingKwId] = useState<string | null>(null);
  const [analyzingCompId, setAnalyzingCompId] = useState<string | null>(null);
  const [expandedCompId, setExpandedCompId] = useState<string | null>(null);
  const [customCompUrls, setCustomCompUrls] = useState<Record<string, string>>(
    {}
  );

  // Custom keyword + title form
  const [newTitle, setNewTitle] = useState("");
  const [newKeyword, setNewKeyword] = useState("");
  const [newDate, setNewDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dupWarning, setDupWarning] = useState<DuplicateCheckState | null>(null);
  const [customBrief, setCustomBrief] = useState("");

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editKeyword, setEditKeyword] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  const loadKeywords = useCallback(async (siteId: string) => {
    if (!siteId) return;
    const res = await fetch(`/api/keywords?siteId=${siteId}`);
    const json = await res.json();
    setKeywords(json.keywords || []);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch("/api/sites");
      const json = await res.json();
      if (!active) return;
      const list: SiteOption[] = json.sites || [];
      setSites(list);
      if (list.length > 0) {
        setSelectedSiteId((prev) => prev || list[0].id);
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSiteId) return;
    let active = true;
    (async () => {
      const res = await fetch(`/api/keywords?siteId=${selectedSiteId}`);
      const json = await res.json();
      if (active) {
        setKeywords(json.keywords || []);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedSiteId]);

  // Debounced live duplicate check when typing a custom keyword
  useEffect(() => {
    const kw = newKeyword.trim();
    if (!selectedSiteId || kw.length < 3) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/keywords", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "check-duplicate",
            siteId: selectedSiteId,
            keyword: kw,
          }),
        });
        if (res.ok) {
          const json = await res.json();
          setDupWarning(json.duplicate || null);
        }
      } catch {
        // ignore transient errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [newKeyword, selectedSiteId]);

  const handleGeneratePlan = async (count = 30) => {
    if (!selectedSiteId) return;
    setGeneratingPlan(true);
    setError(null);
    setInfoBanner(null);
    try {
      const res = await fetch("/api/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          siteId: selectedSiteId,
          count,
          focusTopic: focusTopic.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to generate keyword calendar");
      } else {
        const skipped = Array.isArray(json.skippedDuplicates)
          ? json.skippedDuplicates.length
          : 0;
        setInfoBanner(
          `Planned ${json.count} unique blog titles & keywords${
            skipped > 0
              ? ` (automatically filtered ${skipped} duplicate / cannibalizing topic${skipped === 1 ? "" : "s"})`
              : " — 0 duplicates detected"
          }.`
        );
        await loadKeywords(selectedSiteId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation error");
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleAddCustom = async (e: React.FormEvent, force = false) => {
    e.preventDefault();
    if (!selectedSiteId || !newKeyword.trim()) return;
    setError(null);
    setInfoBanner(null);
    const res = await fetch("/api/keywords", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId: selectedSiteId,
        title: newTitle.trim() || undefined,
        keyword: newKeyword.trim(),
        scheduledDate: newDate,
        force,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      setNewTitle("");
      setNewKeyword("");
      setDupWarning(null);
      setInfoBanner(`Added "${json.keyword.title}" (${json.keyword.keyword}).`);
      await loadKeywords(selectedSiteId);
    } else if (res.status === 409) {
      setDupWarning(
        json.duplicate || { isDuplicate: true, reason: json.error }
      );
      setError(json.error || "Duplicate keyword detected.");
    } else {
      setError(json.error || "Failed to add keyword.");
    }
  };

  const handleAnalyzeCompetitors = async (kw: KeywordItem) => {
    setAnalyzingCompId(kw.id);
    setError(null);
    try {
      const rawUrls = (customCompUrls[kw.id] || "")
        .split(/[\n,]/)
        .map((u) => u.trim())
        .filter(Boolean);
      const res = await fetch(`/api/keywords/${kw.id}/competitors`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          competitorUrls: rawUrls.length > 0 ? rawUrls : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Competitor analysis failed");
      } else {
        setKeywords((prev) =>
          prev.map((item) => (item.id === kw.id ? json.keyword : item))
        );
        setExpandedCompId(kw.id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Competitor analysis failed"
      );
    } finally {
      setAnalyzingCompId(null);
    }
  };

  const handleStartEdit = (kw: KeywordItem) => {
    setEditingId(kw.id);
    setEditTitle(kw.title || kw.keyword);
    setEditKeyword(kw.keyword);
  };

  const handleSaveEdit = async (id: string) => {
    setSavingEdit(true);
    setError(null);
    try {
      const res = await fetch(`/api/keywords/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          keyword: editKeyword.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to update calendar item");
      } else {
        setKeywords((prev) =>
          prev.map((k) => (k.id === id ? json.keyword : k))
        );
        setEditingId(null);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleGenerateArticle = async (kw: KeywordItem) => {
    setGeneratingKwId(kw.id);
    setError(null);
    try {
      const res = await fetch("/api/articles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: kw.siteId,
          keywordId: kw.id,
          customInstructions: customBrief.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Article generation failed");
        await loadKeywords(selectedSiteId);
      } else {
        router.push(`/articles/${json.article.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Article generation failed");
    } finally {
      setGeneratingKwId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await fetch(`/api/keywords/${id}`, { method: "DELETE" });
    setKeywords((prev) => prev.filter((k) => k.id !== id));
    if (expandedCompId === id) setExpandedCompId(null);
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading calendar...
      </div>
    );
  }

  if (sites.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-800 p-12 text-center space-y-3">
        <CalendarDays className="h-8 w-8 text-zinc-600 mx-auto" />
        <div className="text-sm text-zinc-300">
          Add a website first to build your 30-day SEO & GEO content calendar.
        </div>
        <Link
          href="/sites"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 text-zinc-950 font-semibold text-sm"
        >
          Go to Sites
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            30-Day Content Calendar
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Plans unique SEO blog titles &amp; long-tail keywords with
            anti-duplicate protection, safe keyword density budgets, and live
            competitor benchmarks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={focusTopic}
            onChange={(e) => setFocusTopic(e.target.value)}
            placeholder="Optional seed topic (e.g., AI CRM)"
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 w-52"
          />

          <button
            onClick={() => handleGeneratePlan(30)}
            disabled={generatingPlan}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold text-sm cursor-pointer"
          >
            {generatingPlan ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {generatingPlan
              ? "Researching Titles & Keywords..."
              : "Generate 30-Day Plan"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {infoBanner && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{infoBanner}</span>
        </div>
      )}

      {/* Add custom title + keyword with live duplicate check */}
      <form
        onSubmit={(e) => handleAddCustom(e, false)}
        className="rounded-xl border border-zinc-800 bg-[#111114] p-4 space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={newKeyword}
            onChange={(e) => {
              const val = e.target.value;
              setNewKeyword(val);
              if (val.trim().length < 3) setDupWarning(null);
            }}
            placeholder="Target keyword (e.g., best headless cms for nextjs)"
            className="md:col-span-4 rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Planned blog title (45–64 chars, optional)"
            className="md:col-span-4 rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
          <input
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="md:col-span-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
          />
          <button
            type="submit"
            disabled={!newKeyword.trim() || Boolean(dupWarning?.isDuplicate)}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-sm font-medium text-zinc-100 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add Topic
          </button>
        </div>

        {dupWarning?.isDuplicate && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              {dupWarning.reason}
            </span>
            <button
              type="button"
              onClick={(e) => handleAddCustom(e, true)}
              className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-medium cursor-pointer"
            >
              Add Anyway
            </button>
          </div>
        )}
      </form>

      {/* Optional pre-generation custom brief */}
      <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4 space-y-2">
        <label className="block text-xs font-medium text-zinc-400">
          Optional Article Requirements / Brief (applied when you click
          &ldquo;Write Now&rdquo;)
        </label>
        <textarea
          rows={2}
          value={customBrief}
          onChange={(e) => setCustomBrief(e.target.value)}
          placeholder="e.g., Include a US vs remote pricing comparison table, add a CTA to /book-demo, focus on Series A SaaS teams..."
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
      </div>

      {/* Keywords Table */}
      <div className="rounded-2xl border border-zinc-800 bg-[#111114] overflow-hidden">
        {keywords.length === 0 ? (
          <div className="p-12 text-center text-sm text-zinc-400">
            No topics scheduled yet. Click{" "}
            <strong className="text-zinc-200">Generate 30-Day Plan</strong>{" "}
            above to research unique blog titles &amp; keywords automatically!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-800 bg-zinc-900/60 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Planned Title &amp; Keyword</th>
                  <th className="px-4 py-3">Safe Density</th>
                  <th className="px-4 py-3">Cluster / Intent</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {keywords.map((kw) => {
                  const secondary = parseJsonSafe<string[]>(
                    kw.secondaryKeywords,
                    []
                  );
                  const comp = parseJsonSafe<CompetitorBenchmark | null>(
                    kw.competitorData,
                    null
                  );
                  const hasComp = Boolean(comp && comp.summary);
                  const isExpanded = expandedCompId === kw.id;
                  const isEditing = editingId === kw.id;

                  return (
                    <Fragment key={kw.id}>
                      <tr className="hover:bg-zinc-900/40 transition-colors align-top">
                        <td className="px-4 py-3 font-mono text-xs text-zinc-400 whitespace-nowrap">
                          {kw.scheduledDate}
                        </td>
                        <td className="px-4 py-3 min-w-[300px] max-w-[440px]">
                          {isEditing ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                placeholder="Planned blog title"
                                className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                              />
                              <input
                                type="text"
                                value={editKeyword}
                                onChange={(e) => setEditKeyword(e.target.value)}
                                placeholder="Target keyword"
                                className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-emerald-300"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => handleSaveEdit(kw.id)}
                                  disabled={savingEdit}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                                >
                                  <Check className="h-3 w-3" /> Save
                                </button>
                                <button
                                  onClick={() => setEditingId(null)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-800 text-zinc-300 text-xs cursor-pointer"
                                >
                                  <X className="h-3 w-3" /> Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div className="font-semibold text-zinc-100 leading-snug flex items-start gap-1.5">
                                <span>{kw.title || kw.keyword}</span>
                                <button
                                  onClick={() => handleStartEdit(kw)}
                                  className="text-zinc-500 hover:text-zinc-200 mt-0.5 shrink-0 cursor-pointer"
                                  title="Edit title & keyword"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="text-xs text-emerald-400 font-medium">
                                Keyword: {kw.keyword}
                              </div>
                              {kw.rationale && (
                                <div className="text-[11px] text-zinc-400 leading-snug">
                                  {kw.rationale}
                                </div>
                              )}
                              {secondary.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {secondary.slice(0, 4).map((sk) => (
                                    <span
                                      key={sk}
                                      className="px-1.5 py-0.5 rounded bg-zinc-800/80 text-[10px] text-zinc-400"
                                    >
                                      {sk}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="text-xs font-semibold text-zinc-200">
                            {kw.recommendedMinMentions || 4}–
                            {kw.recommendedMaxMentions || 9}× max
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            0.5%–1.8% safe
                          </div>
                          {hasComp && comp && (
                            <div className="text-[11px] text-indigo-300 mt-0.5">
                              Comp avg: {comp.summary.avgWordCount}w ·{" "}
                              {comp.summary.avgKeywordCount}×
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs text-zinc-300">
                            {kw.cluster}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-800 text-zinc-300 capitalize">
                              {kw.intent}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium capitalize ${
                                kw.difficulty === "low"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : kw.difficulty === "medium"
                                    ? "bg-amber-500/15 text-amber-300"
                                    : "bg-rose-500/15 text-rose-300"
                              }`}
                            >
                              {kw.difficulty}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
                              kw.status === "published"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : kw.status === "generated"
                                  ? "bg-indigo-500/20 text-indigo-300"
                                  : kw.status === "failed"
                                    ? "bg-rose-500/20 text-rose-300"
                                    : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            {kw.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() =>
                                hasComp
                                  ? setExpandedCompId(isExpanded ? null : kw.id)
                                  : handleAnalyzeCompetitors(kw)
                              }
                              disabled={analyzingCompId === kw.id}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                                hasComp
                                  ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-300 hover:bg-indigo-500/25"
                                  : "bg-zinc-800/80 border-zinc-700 text-zinc-300 hover:bg-zinc-700"
                              }`}
                              title="Compare top ranking competitors"
                            >
                              {analyzingCompId === kw.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Radar className="h-3.5 w-3.5" />
                              )}
                              {hasComp ? (
                                <>
                                  SERP
                                  {isExpanded ? (
                                    <ChevronUp className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                </>
                              ) : (
                                "Compare"
                              )}
                            </button>

                            {kw.articleId ? (
                              <Link
                                href={`/articles/${kw.articleId}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-emerald-300"
                              >
                                View <ExternalLink className="h-3 w-3" />
                              </Link>
                            ) : (
                              <button
                                onClick={() => handleGenerateArticle(kw)}
                                disabled={generatingKwId !== null}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-semibold text-emerald-300 disabled:opacity-50 cursor-pointer"
                              >
                                {generatingKwId === kw.id ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Writing...
                                  </>
                                ) : (
                                  <>
                                    <Wand2 className="h-3.5 w-3.5" />
                                    Write Now
                                  </>
                                )}
                              </button>
                            )}
                            <button
                              onClick={() => handleDelete(kw.id)}
                              className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                              title="Delete topic"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Competitor Benchmark Drawer */}
                      {isExpanded && hasComp && comp && (
                        <tr className="bg-zinc-950/80">
                          <td colSpan={6} className="px-5 py-4">
                            <div className="space-y-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-indigo-300 uppercase tracking-wider">
                                    Competitor SERP Benchmark
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-zinc-800 text-[10px] text-zinc-300">
                                    {comp.source === "live_serp"
                                      ? "Live SERP Crawl"
                                      : comp.source === "custom_urls"
                                        ? "Custom Competitor URLs"
                                        : "AI SERP Estimate"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    value={customCompUrls[kw.id] || ""}
                                    onChange={(e) =>
                                      setCustomCompUrls((prev) => ({
                                        ...prev,
                                        [kw.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Optional competitor URLs (comma-separated)"
                                    className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 w-72"
                                  />
                                  <button
                                    onClick={() => handleAnalyzeCompetitors(kw)}
                                    disabled={analyzingCompId === kw.id}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 text-xs font-medium cursor-pointer"
                                  >
                                    {analyzingCompId === kw.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Radar className="h-3 w-3" />
                                    )}
                                    Re-Analyze
                                  </button>
                                </div>
                              </div>

                              {/* Summary Cards */}
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div className="rounded-lg border border-zinc-800 bg-[#111114] p-3">
                                  <div className="text-[11px] text-zinc-400">
                                    Target Word Count
                                  </div>
                                  <div className="text-sm font-bold text-emerald-300 mt-0.5">
                                    {comp.summary.recommendedWordCount.toLocaleString()}{" "}
                                    words
                                  </div>
                                  <div className="text-[10px] text-zinc-500">
                                    Comp avg:{" "}
                                    {comp.summary.avgWordCount.toLocaleString()}
                                    w
                                  </div>
                                </div>
                                <div className="rounded-lg border border-zinc-800 bg-[#111114] p-3">
                                  <div className="text-[11px] text-zinc-400">
                                    Safe Keyword Mentions
                                  </div>
                                  <div className="text-sm font-bold text-emerald-300 mt-0.5">
                                    {comp.summary.recommendedMinMentions}–
                                    {comp.summary.recommendedMaxMentions}× max
                                  </div>
                                  <div className="text-[10px] text-zinc-500">
                                    Comp avg: {comp.summary.avgKeywordCount}× (
                                    {comp.summary.avgKeywordDensity}%)
                                  </div>
                                </div>
                                <div className="rounded-lg border border-zinc-800 bg-[#111114] p-3">
                                  <div className="text-[11px] text-zinc-400">
                                    Avg Headings
                                  </div>
                                  <div className="text-sm font-bold text-zinc-100 mt-0.5">
                                    {comp.summary.avgHeadings} H2/H3s
                                  </div>
                                  <div className="text-[10px] text-zinc-500">
                                    {comp.competitors.length} pages crawled
                                  </div>
                                </div>
                                <div className="rounded-lg border border-zinc-800 bg-[#111114] p-3">
                                  <div className="text-[11px] text-zinc-400">
                                    Auto-Applied to Draft
                                  </div>
                                  <div className="text-sm font-bold text-indigo-300 mt-0.5">
                                    Ready to Outrank
                                  </div>
                                  <div className="text-[10px] text-zinc-500">
                                    Used when clicking Write Now
                                  </div>
                                </div>
                              </div>

                              {/* Crawled Competitors Table */}
                              {comp.competitors.length > 0 && (
                                <div className="overflow-x-auto rounded-lg border border-zinc-800">
                                  <table className="w-full text-xs text-left">
                                    <thead className="bg-zinc-900/70 text-zinc-400">
                                      <tr>
                                        <th className="px-3 py-2">
                                          Competitor Page
                                        </th>
                                        <th className="px-3 py-2">Words</th>
                                        <th className="px-3 py-2">
                                          Keyword Count
                                        </th>
                                        <th className="px-3 py-2">Density</th>
                                        <th className="px-3 py-2">Headings</th>
                                        <th className="px-3 py-2">
                                          Table / FAQ
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-800/70">
                                      {comp.competitors.map((c) => (
                                        <tr key={c.url}>
                                          <td className="px-3 py-2 max-w-[320px]">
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
                                          <td className="px-3 py-2 text-zinc-300">
                                            {c.wordCount.toLocaleString()}
                                          </td>
                                          <td className="px-3 py-2 text-zinc-300">
                                            {c.keywordCount}×
                                          </td>
                                          <td className="px-3 py-2">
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
                                          <td className="px-3 py-2 text-zinc-300">
                                            {c.h2Count} H2 · {c.h3Count} H3
                                          </td>
                                          <td className="px-3 py-2 text-zinc-400">
                                            {c.hasTable ? "Table ✓" : "No table"}{" "}
                                            · {c.hasFaq ? "FAQ ✓" : "No FAQ"}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}

                              {/* Content Gaps */}
                              {comp.summary.contentGaps.length > 0 && (
                                <div className="space-y-1">
                                  <div className="text-[11px] font-semibold text-zinc-300">
                                    How to Beat These Competitors:
                                  </div>
                                  <ul className="list-disc pl-4 space-y-1 text-xs text-zinc-400">
                                    {comp.summary.contentGaps.map((gap, i) => (
                                      <li key={i}>{gap}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
