import { NextRequest, NextResponse } from "next/server";
import { ensureDb, getSql, checkRateLimit } from "@/lib/db";
import { callProvider, getProviders, ProviderId } from "@/lib/providers";
import { estimateCost } from "@/lib/pricing";

export const runtime = "nodejs";
export const maxDuration = 60;

interface RunBody {
  prompt?: string;
  budgetUsd?: number;
  maxOutputTokens?: number;
  temperature?: number;
  providers?: ProviderId[];
}

const ALL_PROVIDERS: ProviderId[] = ["anthropic", "openai", "gemini"];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export async function POST(req: NextRequest) {
  let body: RunBody;
  try {
    body = (await req.json()) as RunBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const prompt = (body.prompt || "").trim();
  if (!prompt) {
    return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  }
  if (prompt.length > 20000) {
    return NextResponse.json({ error: "prompt too long (max 20000 chars)" }, { status: 400 });
  }

  const maxBudgetUsd = Number(process.env.MAX_BUDGET_USD || "0.5") || 0.5;
  const requestedBudget = typeof body.budgetUsd === "number" && body.budgetUsd > 0 ? body.budgetUsd : 0.05;
  const budgetUsd = Math.min(requestedBudget, maxBudgetUsd);
  const maxOutputTokens = clamp(body.maxOutputTokens ?? 1024, 16, 8192);
  const temperature = clamp(body.temperature ?? 0.7, 0, 2);

  const requested = (body.providers && body.providers.length ? body.providers : ALL_PROVIDERS)
    .filter((p): p is ProviderId => ALL_PROVIDERS.includes(p));

  const providers = getProviders().filter((p) => requested.includes(p.id));
  const configured = providers.filter((p) => p.configured);
  if (configured.length === 0) {
    return NextResponse.json(
      { error: "No selected providers are configured. Set ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY." },
      { status: 400 },
    );
  }

  const callable = configured.filter((p) => estimateCost(p.id, prompt, maxOutputTokens) <= budgetUsd);
  const skipped = configured.filter((p) => !callable.includes(p));

  await ensureDb();
  const sql = getSql();

  const ip = (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "").split(",")[0].trim();
  if (ip) {
    const rate = await checkRateLimit(ip);
    if (!rate.allowed) {
      return NextResponse.json({ error: "Rate limit reached. Try again in an hour." }, { status: 429 });
    }
  }

  const totalStart = Date.now();
  const settled = await Promise.allSettled(
    callable.map((p) => callProvider(p.id, p.model, { prompt, maxOutputTokens, temperature })),
  );
  const totalLatencyMs = Date.now() - totalStart;

  const results = settled.map((r, i) => {
    if (r.status === "fulfilled") return r.value;
    const p = callable[i];
    const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
    return { provider: p.id, model: p.model, status: "error" as const, error: msg };
  });

  const skippedResults = skipped.map((p) => ({
    provider: p.id,
    model: p.model,
    status: "skipped" as const,
    error: `Estimated cost exceeds budget of $${budgetUsd}`,
  }));

  const all = [...results, ...skippedResults];
  const totalCost = results.reduce((sum, r) => sum + (r.costUsd || 0), 0);

  let runId: number | null = null;
  try {
    const runRow = await sql`
      INSERT INTO mr_runs (prompt, budget_usd, total_cost_usd, total_latency_ms)
      VALUES (${prompt}, ${budgetUsd}, ${totalCost}, ${totalLatencyMs})
      RETURNING id
    `;
    runId = runRow[0]?.id ?? null;
    if (runId) {
      for (const r of all) {
        const isOk = r.status === "ok";
        const okResp = isOk ? (r.response ?? null) : null;
        const okIn = isOk ? (r.inputTokens ?? null) : null;
        const okOut = isOk ? (r.outputTokens ?? null) : null;
        const okCost = isOk ? (r.costUsd ?? null) : null;
        const okLat = isOk ? (r.latencyMs ?? null) : null;
        const errStr = !isOk ? (r.error ?? null) : null;
        await sql`
          INSERT INTO mr_results (run_id, provider, model, response, input_tokens, output_tokens, cost_usd, latency_ms, error, status)
          VALUES (${runId}, ${r.provider}, ${r.model}, ${okResp}, ${okIn}, ${okOut}, ${okCost}, ${okLat}, ${errStr}, ${r.status})
        `;
      }
    }
  } catch (err) {
    console.error("Failed to persist run:", err);
  }

  return NextResponse.json({
    runId,
    totalCostUsd: totalCost,
    totalLatencyMs,
    budgetUsd,
    results: all,
  });
}
