// Returns the copy-paste TypeScript snippet shown in the UI.
// One file, no SDK dependencies, drops straight into a Next.js route handler.

export function getRouterSnippet(): string {
  return `// lib/route.ts - Multi-provider model router with budget cap.
// No SDK dependencies, uses fetch only. Drop into any Next.js project.

type ProviderId = "anthropic" | "openai" | "gemini";

interface RouteOpts {
  prompt: string;
  budgetUsd: number;
  maxOutputTokens?: number;
  temperature?: number;
  preferred?: ProviderId[];
}

interface RouteResult {
  provider: ProviderId;
  model: string;
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
}

const PRICING: Record<ProviderId, { in: number; out: number }> = {
  // USD per 1M tokens. Override these for your contracts.
  anthropic: { in: 15, out: 75 },
  openai: { in: 5, out: 15 },
  gemini: { in: 7, out: 21 },
};

function calcCost(p: ProviderId, inT: number, outT: number) {
  return (inT / 1e6) * PRICING[p].in + (outT / 1e6) * PRICING[p].out;
}

function estimate(prompt: string, maxOut: number) {
  const inT = Math.ceil(prompt.length / 4);
  return { inT, outT: maxOut };
}

async function callAnthropic(opts: Required<Pick<RouteOpts, "prompt" | "maxOutputTokens" | "temperature">>): Promise<RouteResult> {
  const start = Date.now();
  const model = process.env.ANTHROPIC_MODEL || "claude-opus-4-7";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: opts.maxOutputTokens,
      temperature: opts.temperature,
      messages: [{ role: "user", content: opts.prompt }],
    }),
  });
  if (!res.ok) throw new Error(\`anthropic \${res.status}\`);
  const data = await res.json();
  const text = (data.content || []).map((c: { text?: string }) => c.text || "").join("");
  const inputTokens = data.usage?.input_tokens || 0;
  const outputTokens = data.usage?.output_tokens || 0;
  return {
    provider: "anthropic",
    model,
    text,
    inputTokens,
    outputTokens,
    costUsd: calcCost("anthropic", inputTokens, outputTokens),
    latencyMs: Date.now() - start,
  };
}

async function callOpenAI(opts: Required<Pick<RouteOpts, "prompt" | "maxOutputTokens" | "temperature">>): Promise<RouteResult> {
  const start = Date.now();
  const model = process.env.OPENAI_MODEL || "gpt-5.5";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: \`Bearer \${process.env.OPENAI_API_KEY}\`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: opts.prompt }],
      temperature: opts.temperature,
      max_tokens: opts.maxOutputTokens,
    }),
  });
  if (!res.ok) throw new Error(\`openai \${res.status}\`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  const inputTokens = data.usage?.prompt_tokens || 0;
  const outputTokens = data.usage?.completion_tokens || 0;
  return {
    provider: "openai",
    model,
    text,
    inputTokens,
    outputTokens,
    costUsd: calcCost("openai", inputTokens, outputTokens),
    latencyMs: Date.now() - start,
  };
}

async function callGemini(opts: Required<Pick<RouteOpts, "prompt" | "maxOutputTokens" | "temperature">>): Promise<RouteResult> {
  const start = Date.now();
  const model = process.env.GEMINI_MODEL || "gemini-3.0-pro";
  const res = await fetch(
    \`https://generativelanguage.googleapis.com/v1beta/models/\${model}:generateContent?key=\${process.env.GEMINI_API_KEY}\`,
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
  );
  if (!res.ok) throw new Error(\`gemini \${res.status}\`);
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((p: { text?: string }) => p.text || "")
    .join("");
  const inputTokens = data.usageMetadata?.promptTokenCount || 0;
  const outputTokens = data.usageMetadata?.candidatesTokenCount || 0;
  return {
    provider: "gemini",
    model,
    text,
    inputTokens,
    outputTokens,
    costUsd: calcCost("gemini", inputTokens, outputTokens),
    latencyMs: Date.now() - start,
  };
}

const CALLERS: Record<ProviderId, (opts: Required<Pick<RouteOpts, "prompt" | "maxOutputTokens" | "temperature">>) => Promise<RouteResult>> = {
  anthropic: callAnthropic,
  openai: callOpenAI,
  gemini: callGemini,
};

// Tries providers in 'preferred' order, skipping any whose estimated cost
// would exceed the remaining budget. Returns the first successful result.
export async function route(opts: RouteOpts): Promise<RouteResult> {
  const maxOutputTokens = opts.maxOutputTokens ?? 1024;
  const temperature = opts.temperature ?? 0.7;
  const order: ProviderId[] = opts.preferred && opts.preferred.length
    ? opts.preferred
    : ["anthropic", "openai", "gemini"];

  const errors: string[] = [];
  for (const id of order) {
    const { inT, outT } = estimate(opts.prompt, maxOutputTokens);
    const est = calcCost(id, inT, outT);
    if (est > opts.budgetUsd) {
      errors.push(\`\${id}: estimated $\${est.toFixed(4)} exceeds budget\`);
      continue;
    }
    try {
      return await CALLERS[id]({ prompt: opts.prompt, maxOutputTokens, temperature });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(\`\${id}: \${msg}\`);
    }
  }
  throw new Error("All providers failed: " + errors.join(" | "));
}
`;
}
