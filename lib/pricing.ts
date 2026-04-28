// Default pricing in USD per 1,000,000 tokens.
// Override via env: ANTHROPIC_INPUT_COST, ANTHROPIC_OUTPUT_COST, etc.
// Defaults are best-effort estimates; double-check current provider pricing.

export interface ProviderPricing {
  inputPerMTok: number;
  outputPerMTok: number;
}

function num(env: string | undefined, fallback: number): number {
  if (!env) return fallback;
  const parsed = Number(env);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getPricing(provider: "anthropic" | "openai" | "gemini"): ProviderPricing {
  if (provider === "anthropic") {
    return {
      inputPerMTok: num(process.env.ANTHROPIC_INPUT_COST, 15),
      outputPerMTok: num(process.env.ANTHROPIC_OUTPUT_COST, 75),
    };
  }
  if (provider === "openai") {
    return {
      inputPerMTok: num(process.env.OPENAI_INPUT_COST, 5),
      outputPerMTok: num(process.env.OPENAI_OUTPUT_COST, 15),
    };
  }
  return {
    inputPerMTok: num(process.env.GEMINI_INPUT_COST, 7),
    outputPerMTok: num(process.env.GEMINI_OUTPUT_COST, 21),
  };
}

export function calcCost(provider: "anthropic" | "openai" | "gemini", inputTokens: number, outputTokens: number): number {
  const p = getPricing(provider);
  const cost = (inputTokens / 1_000_000) * p.inputPerMTok + (outputTokens / 1_000_000) * p.outputPerMTok;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

// Rough char-to-token estimator. Good enough for budget gating; real token
// counts come back from the provider response.
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function estimateCost(provider: "anthropic" | "openai" | "gemini", prompt: string, maxOutputTokens: number): number {
  return calcCost(provider, estimateTokens(prompt), maxOutputTokens);
}
