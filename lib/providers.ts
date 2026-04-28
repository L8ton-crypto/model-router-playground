import { calcCost } from "./pricing";

export type ProviderId = "anthropic" | "openai" | "gemini";

export interface ProviderConfig {
  id: ProviderId;
  label: string;
  model: string;
  configured: boolean;
}

export interface CallOpts {
  prompt: string;
  maxOutputTokens: number;
  temperature: number;
}

export interface CallResult {
  provider: ProviderId;
  model: string;
  status: "ok" | "error" | "skipped";
  response?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  latencyMs?: number;
  error?: string;
}

export function getProviders(): ProviderConfig[] {
  return [
    {
      id: "anthropic",
      label: "Claude",
      model: process.env.ANTHROPIC_MODEL || "claude-opus-4-7",
      configured: Boolean(process.env.ANTHROPIC_API_KEY),
    },
    {
      id: "openai",
      label: "GPT",
      model: process.env.OPENAI_MODEL || "gpt-5.5",
      configured: Boolean(process.env.OPENAI_API_KEY),
    },
    {
      id: "gemini",
      label: "Gemini",
      model: process.env.GEMINI_MODEL || "gemini-3.0-pro",
      configured: Boolean(process.env.GEMINI_API_KEY),
    },
  ];
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callAnthropic(model: string, opts: CallOpts, timeoutMs: number): Promise<CallResult> {
  const start = Date.now();
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { provider: "anthropic", model, status: "error", error: "ANTHROPIC_API_KEY not set" };
  }
  try {
    const res = await fetchWithTimeout(
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: opts.maxOutputTokens,
          temperature: opts.temperature,
          messages: [{ role: "user", content: opts.prompt }],
        }),
      },
      timeoutMs,
    );
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const text = await res.text();
      return { provider: "anthropic", model, status: "error", error: `HTTP ${res.status}: ${text.slice(0, 300)}`, latencyMs };
    }
    const data = await res.json();
    const text = Array.isArray(data?.content)
      ? data.content.map((c: { text?: string }) => c.text || "").join("")
      : "";
    const inputTokens: number = data?.usage?.input_tokens ?? 0;
    const outputTokens: number = data?.usage?.output_tokens ?? 0;
    const costUsd = calcCost("anthropic", inputTokens, outputTokens);
    return { provider: "anthropic", model, status: "ok", response: text, inputTokens, outputTokens, costUsd, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    return { provider: "anthropic", model, status: "error", error: msg, latencyMs };
  }
}

async function callOpenAI(model: string, opts: CallOpts, timeoutMs: number): Promise<CallResult> {
  const start = Date.now();
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { provider: "openai", model, status: "error", error: "OPENAI_API_KEY not set" };
  }
  try {
    const res = await fetchWithTimeout(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: opts.prompt }],
          temperature: opts.temperature,
          max_tokens: opts.maxOutputTokens,
        }),
      },
      timeoutMs,
    );
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const text = await res.text();
      return { provider: "openai", model, status: "error", error: `HTTP ${res.status}: ${text.slice(0, 300)}`, latencyMs };
    }
    const data = await res.json();
    const text: string = data?.choices?.[0]?.message?.content ?? "";
    const inputTokens: number = data?.usage?.prompt_tokens ?? 0;
    const outputTokens: number = data?.usage?.completion_tokens ?? 0;
    const costUsd = calcCost("openai", inputTokens, outputTokens);
    return { provider: "openai", model, status: "ok", response: text, inputTokens, outputTokens, costUsd, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    return { provider: "openai", model, status: "error", error: msg, latencyMs };
  }
}

async function callGemini(model: string, opts: CallOpts, timeoutMs: number): Promise<CallResult> {
  const start = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { provider: "gemini", model, status: "error", error: "GEMINI_API_KEY not set" };
  }
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${apiKey}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: opts.prompt }] }],
          generationConfig: {
            temperature: opts.temperature,
            maxOutputTokens: opts.maxOutputTokens,
          },
        }),
      },
      timeoutMs,
    );
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const text = await res.text();
      return { provider: "gemini", model, status: "error", error: `HTTP ${res.status}: ${text.slice(0, 300)}`, latencyMs };
    }
    const data = await res.json();
    const text: string = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || "")
      .join("") ?? "";
    const inputTokens: number = data?.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens: number = data?.usageMetadata?.candidatesTokenCount ?? 0;
    const costUsd = calcCost("gemini", inputTokens, outputTokens);
    return { provider: "gemini", model, status: "ok", response: text, inputTokens, outputTokens, costUsd, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg = err instanceof Error ? err.message : String(err);
    return { provider: "gemini", model, status: "error", error: msg, latencyMs };
  }
}

export function callProvider(provider: ProviderId, model: string, opts: CallOpts, timeoutMs = 60_000): Promise<CallResult> {
  if (provider === "anthropic") return callAnthropic(model, opts, timeoutMs);
  if (provider === "openai") return callOpenAI(model, opts, timeoutMs);
  return callGemini(model, opts, timeoutMs);
}
