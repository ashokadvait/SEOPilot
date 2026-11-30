import { db, ensureDb } from "@/db";

export type AiProvider = "gemini" | "groq" | "openai" | "anthropic" | "openrouter";

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
}

export const PROVIDER_MODELS: Record<
  AiProvider,
  { label: string; freeHint: string; models: string[] }
> = {
  gemini: {
    label: "Google Gemini (Free Tier Available)",
    freeHint: "Get a free API key at aistudio.google.com/apikey",
    models: [
      "gemini-2.5-flash",
      "gemini-2.5-pro",
      "gemini-2.0-flash",
      "gemini-2.0-flash-lite",
    ],
  },
  groq: {
    label: "Groq (Ultra-Fast Free Tier)",
    freeHint: "Get a free API key at console.groq.com/keys",
    models: [
      "openai/gpt-oss-120b",
      "qwen/qwen3.8-27b",
      "openai/gpt-oss-20b",
    ],
  },
  openrouter: {
    label: "OpenRouter (Free & Paid Models)",
    freeHint: "Supports free models like meta-llama/llama-3.3-70b-instruct:free",
    models: [
      "google/gemini-2.5-flash",
      "meta-llama/llama-3.3-70b-instruct:free",
      "deepseek/deepseek-chat-v3-0324:free",
      "openai/gpt-4o-mini",
      "anthropic/claude-3.5-sonnet",
    ],
  },
  openai: {
    label: "OpenAI",
    freeHint: "Requires an OpenAI API key from platform.openai.com",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"],
  },
  anthropic: {
    label: "Anthropic Claude",
    freeHint: "Requires an Anthropic API key from console.anthropic.com",
    models: [
      "claude-sonnet-4-20250514",
      "claude-3-7-sonnet-latest",
      "claude-3-5-sonnet-latest",
      "claude-3-5-haiku-latest",
    ],
  },
};

export async function getActiveAiConfig(): Promise<AiConfig> {
  await ensureDb();
  const row = await db.query.settings.findFirst();
  if (!row || !row.aiApiKey) {
    throw new Error(
      "No AI API key configured. Go to Settings and add a free Gemini, OpenRouter, OpenAI, or Anthropic API key."
    );
  }
  return {
    provider: row.aiProvider as AiProvider,
    apiKey: row.aiApiKey,
    model: row.aiModel,
  };
}

export async function generateText(
  params: {
    system: string;
    prompt: string;
    jsonMode?: boolean;
    temperature?: number;
    maxTokens?: number;
  },
  overrideConfig?: AiConfig
): Promise<string> {
  const config = overrideConfig || (await getActiveAiConfig());
  const temperature = params.temperature ?? 0.6;
  const maxTokens = params.maxTokens ?? 4096;

  if (config.provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      config.model
    )}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.system }] },
        contents: [{ role: "user", parts: [{ text: params.prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          ...(params.jsonMode
            ? { responseMimeType: "application/json" }
            : {}),
        },
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Gemini API error (${res.status}): ${err.slice(0, 300)}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || "")
      .join("");
    if (!text) {
      throw new Error("Gemini returned an empty response.");
    }
    return text;
  }

  if (config.provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: maxTokens,
        temperature,
        system: params.system,
        messages: [{ role: "user", content: params.prompt }],
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(
        `Anthropic API error (${res.status}): ${err.slice(0, 300)}`
      );
    }
    const data = await res.json();
    const text = data?.content
      ?.map((c: { text?: string }) => c.text || "")
      .join("");
    if (!text) {
      throw new Error("Anthropic returned an empty response.");
    }
    return text;
  }

  // OpenAI, Groq, or OpenRouter (OpenAI-compatible)
  const endpoint =
    config.provider === "groq"
      ? "https://api.groq.com/openai/v1/chat/completions"
      : config.provider === "openrouter"
        ? "https://openrouter.ai/api/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.apiKey}`,
  };
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://github.com/openautoseo";
    headers["X-Title"] = "OpenAutoSEO";
  }

  const body: Record<string, unknown> = {
    model: config.model,
    temperature,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: params.system },
      { role: "user", content: params.prompt },
    ],
  };

  if (params.jsonMode && (config.provider === "openai" || config.provider === "groq")) {
    body.response_format = { type: "json_object" };
  }

  if (config.provider === "groq" && config.model.includes("gpt-oss")) {
    body.reasoning_effort = "low";
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(
      `${config.provider.toUpperCase()} API error (${res.status}): ${err.slice(0, 300)}`
    );
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error(`${config.provider} returned an empty response.`);
  }
  return text;
}

export function extractJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const firstBracket = cleaned.indexOf("[");
    const start =
      firstBrace === -1
        ? firstBracket
        : firstBracket === -1
          ? firstBrace
          : Math.min(firstBrace, firstBracket);
    const lastBrace = cleaned.lastIndexOf("}");
    const lastBracket = cleaned.lastIndexOf("]");
    const end = Math.max(lastBrace, lastBracket);

    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error("Could not parse structured JSON from AI response.");
  }
}

