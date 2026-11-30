"use client";

import { useEffect, useState } from "react";
import {
  KeyRound,
  Save,
  CheckCircle2,
  Loader2,
  Sparkles,
  Terminal,
  Copy,
  Check,
} from "lucide-react";

interface ProviderInfo {
  label: string;
  freeHint: string;
  models: string[];
}

export default function SettingsPage() {
  const [providers, setProviders] = useState<Record<string, ProviderInfo>>({});
  const [aiProvider, setAiProvider] = useState("gemini");
  const [aiModel, setAiModel] = useState("gemini-2.5-flash");
  const [aiApiKey, setAiApiKey] = useState("");
  const [maskedKey, setMaskedKey] = useState("");
  const [cronSecret, setCronSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [copiedCron, setCopiedCron] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((j) => {
        setProviders(j.providers || {});
        if (j.settings) {
          setAiProvider(j.settings.aiProvider);
          setAiModel(j.settings.aiModel);
          setMaskedKey(j.settings.aiApiKeyMasked || "");
          setCronSecret(j.settings.cronSecret || "");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleProviderChange = (nextProvider: string) => {
    setAiProvider(nextProvider);
    const list = providers[nextProvider]?.models || [];
    if (list.length > 0) setAiModel(list[0]);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiProvider,
          aiModel,
          aiApiKey: aiApiKey.trim() || undefined,
          cronSecret,
        }),
      });
      if (res.ok) {
        setStatusMsg({ type: "ok", text: "Settings saved locally to SQLite." });
        if (aiApiKey.trim()) {
          setMaskedKey(
            `${aiApiKey.trim().slice(0, 4)}••••${aiApiKey.trim().slice(-4)}`
          );
          setAiApiKey("");
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiProvider,
          aiModel,
          aiApiKey: aiApiKey.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setStatusMsg({ type: "ok", text: `${json.message} — Reply: "${json.reply}"` });
      } else {
        setStatusMsg({ type: "err", text: json.error || "Connection failed" });
      }
    } finally {
      setTesting(false);
    }
  };

  const cronCurl = `curl -X GET "https://YOUR_DOMAIN/api/cron/run" -H "Authorization: Bearer ${cronSecret}"`;

  const handleCopyCron = async () => {
    await navigator.clipboard.writeText(cronCurl);
    setCopiedCron(true);
    setTimeout(() => setCopiedCron(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-zinc-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading settings...
      </div>
    );
  }

  const activeProvider = providers[aiProvider];

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Settings (BYOK & Autopilot Cron)
        </h1>
        <p className="text-sm text-zinc-400 mt-1">
          Bring your own API key so OpenAutoSEO costs $0/month. Google Gemini
          and OpenRouter both offer free tiers.
        </p>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
            statusMsg.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMsg.text}
        </div>
      )}

      {/* AI Provider Section */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <KeyRound className="h-4 w-4 text-emerald-400" />
          AI Provider Configuration
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {Object.entries(providers).map(([id, info]) => (
            <button
              key={id}
              type="button"
              onClick={() => handleProviderChange(id)}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                aiProvider === id
                  ? "border-emerald-500 bg-emerald-500/10"
                  : "border-zinc-800 bg-zinc-950 hover:border-zinc-700"
              }`}
            >
              <div className="text-xs font-semibold text-zinc-100">
                {info.label}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">
                {info.freeHint}
              </div>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Model
            </label>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            >
              {(activeProvider?.models || [aiModel]).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              API Key {maskedKey && `(Saved: ${maskedKey})`}
            </label>
            <input
              type="password"
              value={aiApiKey}
              onChange={(e) => setAiApiKey(e.target.value)}
              placeholder={
                maskedKey ? "Leave blank to keep saved key" : "Paste your API key"
              }
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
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
            Save Settings
          </button>

          <button
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 font-medium text-sm cursor-pointer"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 text-emerald-400" />
            )}
            Test Connection
          </button>
        </div>
      </section>

      {/* Daily Cron Automation Section */}
      <section className="rounded-2xl border border-zinc-800 bg-[#111114] p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <Terminal className="h-4 w-4 text-emerald-400" />
          Daily Autopilot Scheduler (Free Cron)
        </div>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Hit <code className="text-emerald-300">GET /api/cron/run</code> once
          per day using GitHub Actions (free), cron-job.org (free), Vercel Cron,
          or a local crontab. It generates 1 due article per active site and
          auto-publishes to Sanity / WordPress / Webhook.
        </p>

        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            Cron Bearer Secret
          </label>
          <input
            value={cronSecret}
            onChange={(e) => setCronSecret(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 font-mono"
          />
        </div>

        <div className="relative rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 pr-12 font-mono text-xs text-emerald-300 overflow-x-auto">
          {cronCurl}
          <button
            onClick={handleCopyCron}
            className="absolute right-2.5 top-2.5 p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
            title="Copy curl command"
          >
            {copiedCron ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </section>
    </div>
  );
}

