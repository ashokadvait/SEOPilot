"use client";

import { useEffect, useState, useCallback } from "react";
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
} from "lucide-react";

interface SiteOption {
  id: string;
  name: string;
  url: string;
}

interface KeywordItem {
  id: string;
  siteId: string;
  keyword: string;
  cluster: string;
  intent: string;
  difficulty: string;
  priority: number;
  scheduledDate: string;
  status: string;
  articleId: string | null;
}

export default function CalendarPage() {
  const router = useRouter();
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>("");
  const [keywords, setKeywords] = useState<KeywordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [generatingKwId, setGeneratingKwId] = useState<string | null>(null);
  const [newKeyword, setNewKeyword] = useState("");
  const [newDate, setNewDate] = useState("");
  const [customBrief, setCustomBrief] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNewDate(new Date().toISOString().slice(0, 10));
  }, []);

  const loadSites = useCallback(async () => {
    const res = await fetch("/api/sites");
    const json = await res.json();
    const list: SiteOption[] = json.sites || [];
    setSites(list);
    if (list.length > 0 && !selectedSiteId) {
      setSelectedSiteId(list[0].id);
    }
    setLoading(false);
  }, [selectedSiteId]);

  const loadKeywords = useCallback(async (siteId: string) => {
    if (!siteId) return;
    const res = await fetch(`/api/keywords?siteId=${siteId}`);
    const json = await res.json();
    setKeywords(json.keywords || []);
  }, []);

  useEffect(() => {
    loadSites();
  }, [loadSites]);

  useEffect(() => {
    if (selectedSiteId) {
      loadKeywords(selectedSiteId);
    }
  }, [selectedSiteId, loadKeywords]);

  const handleGeneratePlan = async (count = 30) => {
    if (!selectedSiteId) return;
    setGeneratingPlan(true);
    setError(null);
    try {
      const res = await fetch("/api/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          siteId: selectedSiteId,
          count,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to generate keyword calendar");
      } else {
        await loadKeywords(selectedSiteId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation error");
    } finally {
      setGeneratingPlan(false);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSiteId || !newKeyword.trim()) return;
    setError(null);
    const res = await fetch("/api/keywords", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId: selectedSiteId,
        keyword: newKeyword.trim(),
        scheduledDate: newDate,
      }),
    });
    if (res.ok) {
      setNewKeyword("");
      await loadKeywords(selectedSiteId);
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            30-Day Content Calendar
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Auto-planned daily keywords optimized for Google SEO & AI search
            citations.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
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
            {generatingPlan ? "Planning 30 Days..." : "Generate 30-Day Plan"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Add custom keyword */}
      <form
        onSubmit={handleAddCustom}
        className="rounded-xl border border-zinc-800 bg-[#111114] p-4 flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={newKeyword}
          onChange={(e) => setNewKeyword(e.target.value)}
          placeholder="Add a custom target keyword (e.g., best headless cms for nextjs 2026)"
          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
        <input
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
        />
        <button
          type="submit"
          disabled={!newKeyword.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-sm font-medium text-zinc-100 cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Add Keyword
        </button>
      </form>

      {/* Optional pre-generation custom brief */}
      <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4 space-y-2">
        <label className="block text-xs font-medium text-zinc-400">
          Optional Article Requirements / Brief (applied when you click &ldquo;Write Now&rdquo;)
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
            No keywords scheduled yet. Click{" "}
            <strong className="text-zinc-200">Generate 30-Day Plan</strong>{" "}
            above to fill your calendar automatically!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-800 bg-zinc-900/60 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Target Keyword</th>
                  <th className="px-4 py-3">Cluster</th>
                  <th className="px-4 py-3">Intent</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {keywords.map((kw) => (
                  <tr
                    key={kw.id}
                    className="hover:bg-zinc-900/40 transition-colors"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-zinc-400 whitespace-nowrap">
                      {kw.scheduledDate}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-100">
                      {kw.keyword}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-400">
                      {kw.cluster}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-800 text-zinc-300 capitalize">
                        {kw.intent}
                      </span>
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
                      <div className="inline-flex items-center gap-2">
                        {kw.articleId ? (
                          <Link
                            href={`/articles/${kw.articleId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-emerald-300"
                          >
                            View Article <ExternalLink className="h-3 w-3" />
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
                          title="Delete keyword"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
