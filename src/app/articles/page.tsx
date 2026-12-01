"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Loader2, ExternalLink, Sparkles } from "lucide-react";

interface ArticleListItem {
  id: string;
  siteId: string;
  title: string;
  slug: string;
  targetKeyword: string;
  wordCount: number;
  internalLinksCount: number;
  seoScore: number;
  geoScore: number;
  aiDetectionScore: number;
  status: string;
  publishedCms: string;
  publishedUrl: string;
  createdAt: string;
}

export default function ArticlesPage() {
  const [articles, setArticles] = useState<ArticleListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/articles")
      .then((r) => r.json())
      .then((j) => setArticles(j.articles || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading articles...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Generated Articles
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Review, edit, audit SEO/GEO scores, and publish to Sanity,
            WordPress, or MDX.
          </p>
        </div>
        <Link
          href="/calendar"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold text-sm"
        >
          <Sparkles className="h-4 w-4" /> Write from Calendar
        </Link>
      </div>

      {articles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 p-12 text-center space-y-3">
          <FileText className="h-8 w-8 text-zinc-600 mx-auto" />
          <div className="text-sm text-zinc-400">
            No articles generated yet. Pick a keyword in your Content Calendar
            and click &ldquo;Write Now&rdquo;.
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/70 overflow-hidden">
          {articles.map((art) => (
            <Link
              key={art.id}
              href={`/articles/${art.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 hover:bg-zinc-900/50 transition-colors"
            >
              <div className="min-w-0">
                <div className="font-semibold text-zinc-100 truncate">
                  {art.title}
                </div>
                <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
                  <span>Keyword: {art.targetKeyword}</span>
                  <span>•</span>
                  <span>{art.wordCount.toLocaleString()} words</span>
                  <span>•</span>
                  <span>{art.internalLinksCount} internal links</span>
                  <span>•</span>
                  <span>{new Date(art.createdAt).toLocaleDateString()}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-300">
                  SEO {art.seoScore}
                </span>
                <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-500/15 text-indigo-300">
                  GEO {art.geoScore}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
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
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                    art.status === "published"
                      ? "bg-emerald-500/20 text-emerald-200"
                      : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {art.status === "published"
                    ? `${art.publishedCms || "Published"}`
                    : art.status}
                </span>
                <ExternalLink className="h-4 w-4 text-zinc-500" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

