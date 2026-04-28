"use client";

import { useEffect, useMemo, useState } from "react";

interface ProviderInfo {
  id: "anthropic" | "openai" | "gemini";
  label: string;
  model: string;
  configured: boolean;
  pricing: { inputPerMTok: number; outputPerMTok: number };
}

interface RunResult {
  provider: "anthropic" | "openai" | "gemini";
  model: string;
  status: "ok" | "error" | "skipped";
  response?: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  latencyMs?: number;
  error?: string;
}

interface RunResponse {
  runId: number | null;
  totalCostUsd: number;
  totalLatencyMs: number;
  budgetUsd: number;
  results: RunResult[];
}

interface HistoryItem {
  id: number;
  prompt: string;
  budget_usd: string;
  total_cost_usd: string;
  total_latency_ms: number;
  created_at: string;
  results: { provider: string; model: string; status: string; cost_usd: string | null; latency_ms: number | null; output_tokens: number | null }[];
}

const PROVIDER_COLOURS: Record<string, string> = {
  anthropic: "#a78bfa",
  openai: "#34d399",
  gemini: "#22d3ee",
};

const SAMPLE_PROMPTS = [
  "Explain Kafka vs SQS in three bullet points for a senior engineer",
  "Write a one-paragraph LinkedIn post about why you should never couple your app to one model provider",
  "Refactor this for clarity, keeping behaviour identical:\n\nfunction f(x){if(x){return x.map(i=>i*2).filter(i=>i>5)}else{return []}}",
];

export default function Home() {
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [enabled, setEnabled] = useState<Record<string, boolean>>({ anthropic: true, openai: true, gemini: true });
  const [prompt, setPrompt] = useState("");
  const [budget, setBudget] = useState(0.05);
  const [maxOutput, setMaxOutput] = useState(1024);
  const [temperature, setTemperature] = useState(0.7);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<RunResponse | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [showSnippet, setShowSnippet] = useState(false);
  const [snippet, setSnippet] = useState<string>("");
  const [snippetCopied, setSnippetCopied] = useState(false);

  useEffect(() => {
    fetch("/api/providers")
      .then((r) => r.json())
      .then((d) => setProviders(d.providers || []))
      .catch(() => {});
    refreshHistory();
  }, []);

  function refreshHistory() {
    fetch("/api/history?limit=10")
      .then((r) => r.json())
      .then((d) => setHistory(d.runs || []))
      .catch(() => {});
  }

  const configuredCount = providers.filter((p) => p.configured).length;
  const selectedProviders = useMemo(
    () => providers.filter((p) => enabled[p.id]).map((p) => p.id),
    [providers, enabled],
  );

  async function runComparison() {
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError(null);
    setResponse(null);
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          budgetUsd: budget,
          maxOutputTokens: maxOutput,
          temperature,
          providers: selectedProviders,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || `HTTP ${res.status}`);
      } else {
        setResponse(data);
        refreshHistory();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  async function loadSnippet() {
    if (snippet) {
      setShowSnippet(true);
      return;
    }
    try {
      const res = await fetch("/api/snippet");
      const text = await res.text();
      setSnippet(text);
      setShowSnippet(true);
    } catch {
      setError("Could not load snippet");
    }
  }

  async function copySnippet() {
    try {
      await navigator.clipboard.writeText(snippet);
      setSnippetCopied(true);
      setTimeout(() => setSnippetCopied(false), 1800);
    } catch {
      setError("Clipboard write failed");
    }
  }

  return (
    <div className="min-h-screen px-4 py-8 sm:px-8 sm:py-12 max-w-6xl mx-auto">
      <header className="mb-10">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="text-3xl">⚡</div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Model Router Playground</h1>
          <span className="px-2 py-1 text-xs rounded-full border border-[var(--border)] text-[var(--muted)]">free dev tool</span>
        </div>
        <p className="mt-3 text-[var(--muted)] max-w-2xl">
          Paste a prompt, set a budget. The app fans out to Claude, GPT and Gemini in parallel and shows latency, token cost and outputs side by side. Stop coupling to one model.
        </p>
        <div className="mt-3 text-sm text-[var(--muted)] flex flex-wrap gap-3 items-center">
          <span>{configuredCount}/{providers.length} providers configured</span>
          <button onClick={loadSnippet} className="underline underline-offset-2 hover:text-[var(--accent)]">Copy the routing snippet</button>
        </div>
      </header>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4 sm:p-6">
        <label className="block text-sm font-medium mb-2">Prompt</label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Paste a prompt to test against every model..."
          rows={6}
          className="w-full mono text-sm"
          maxLength={20000}
        />
        <div className="mt-2 flex flex-wrap gap-2 text-xs text-[var(--muted)]">
          <span>Try:</span>
          {SAMPLE_PROMPTS.map((p, i) => (
            <button
              key={i}
              onClick={() => setPrompt(p)}
              className="px-2 py-1 rounded border border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--foreground)]"
            >
              sample {i + 1}
            </button>
          ))}
          <span className="ml-auto">{prompt.length}/20000</span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Budget (USD)</label>
            <input
              type="number"
              step="0.01"
              min="0.001"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value) || 0.05)}
              className="w-full mono text-sm"
            />
            <p className="text-xs text-[var(--muted)] mt-1">Per-provider cap. Skipped if estimated cost exceeds budget.</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Max output tokens</label>
            <input
              type="number"
              min="16"
              max="8192"
              step="64"
              value={maxOutput}
              onChange={(e) => setMaxOutput(Number(e.target.value) || 1024)}
              className="w-full mono text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-2">Temperature</label>
            <input
              type="number"
              min="0"
              max="2"
              step="0.1"
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full mono text-sm"
            />
          </div>
        </div>

        <div className="mt-5">
          <label className="block text-sm font-medium mb-2">Providers</label>
          <div className="flex flex-wrap gap-2">
            {providers.map((p) => (
              <label
                key={p.id}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm cursor-pointer ${
                  enabled[p.id] ? "border-[var(--accent)] bg-[var(--panel-2)]" : "border-[var(--border)]"
                } ${!p.configured ? "opacity-60" : ""}`}
                title={p.configured ? "Configured" : "Set the API key in Vercel env"}
              >
                <input
                  type="checkbox"
                  checked={!!enabled[p.id]}
                  disabled={!p.configured}
                  onChange={(e) => setEnabled({ ...enabled, [p.id]: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                <span style={{ color: PROVIDER_COLOURS[p.id] }}>●</span>
                <span className="font-medium">{p.label}</span>
                <span className="mono text-xs text-[var(--muted)]">{p.model}</span>
                {!p.configured && <span className="text-xs text-[var(--bad)]">no key</span>}
              </label>
            ))}
          </div>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <button
            onClick={runComparison}
            disabled={running || !prompt.trim() || configuredCount === 0}
            className="px-5 py-2.5 rounded-lg bg-[var(--accent)] text-black font-medium hover:opacity-90 disabled:opacity-40 transition"
          >
            {running ? "Running..." : "Run comparison"}
          </button>
          {error && <span className="text-sm text-[var(--bad)]">{error}</span>}
          {response && (
            <span className="text-sm text-[var(--muted)]">
              total ${response.totalCostUsd.toFixed(6)} - {response.totalLatencyMs}ms wall
            </span>
          )}
        </div>
      </section>

      {response && (
        <section className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
          {response.results.map((r, i) => (
            <ResultCard key={`${r.provider}-${i}`} result={r} />
          ))}
        </section>
      )}

      <section className="mt-12">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-medium">Recent runs</h2>
          <button onClick={refreshHistory} className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]">refresh</button>
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No runs yet. Run a comparison to populate history.</p>
        ) : (
          <ul className="space-y-2">
            {history.map((h) => (
              <li key={h.id} className="rounded-lg border border-[var(--border)] bg-[var(--panel)] p-3 text-sm">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs text-[var(--muted)] mono">#{h.id}</span>
                  <span className="text-xs text-[var(--muted)]">{new Date(h.created_at).toLocaleString()}</span>
                  <span className="text-xs">${Number(h.total_cost_usd).toFixed(6)}</span>
                  <span className="text-xs text-[var(--muted)]">{h.total_latency_ms}ms</span>
                  <div className="ml-auto flex gap-2">
                    {h.results.map((rr, i) => (
                      <span
                        key={i}
                        className="text-[10px] px-1.5 py-0.5 rounded mono border"
                        style={{ borderColor: PROVIDER_COLOURS[rr.provider] || "var(--border)" }}
                      >
                        {rr.provider}: {rr.status === "ok" ? `${rr.latency_ms}ms` : rr.status}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-1 text-[var(--muted)] line-clamp-1">{h.prompt}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-16 text-xs text-[var(--muted)] flex flex-wrap gap-4 items-center">
        <span>Outputs from each provider are saved to Neon for history.</span>
        <span>Pricing is configurable via env. Defaults are estimates.</span>
        <a href="https://github.com/L8ton-crypto/model-router-playground" className="underline hover:text-[var(--foreground)]">GitHub</a>
      </footer>

      {showSnippet && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 flex items-stretch sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setShowSnippet(false)}
        >
          <div
            className="bg-[var(--panel)] border border-[var(--border)] rounded-xl w-full sm:max-w-3xl max-h-[100vh] sm:max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-[var(--border)]">
              <h3 className="font-medium">Drop-in router (TypeScript)</h3>
              <div className="flex gap-2">
                <button
                  onClick={copySnippet}
                  className="px-3 py-1.5 text-sm rounded bg-[var(--accent)] text-black"
                >
                  {snippetCopied ? "Copied" : "Copy"}
                </button>
                <button
                  onClick={() => setShowSnippet(false)}
                  className="px-3 py-1.5 text-sm rounded border border-[var(--border)]"
                >
                  Close
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto mono text-xs p-4 whitespace-pre">{snippet}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultCard({ result }: { result: RunResult }) {
  const colour = PROVIDER_COLOURS[result.provider] || "var(--accent)";
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--panel)] p-4 flex flex-col min-h-[200px]">
      <div className="flex items-center gap-2 mb-2">
        <span style={{ color: colour }} className="text-lg leading-none">●</span>
        <span className="font-medium capitalize">{result.provider}</span>
        <span className="mono text-xs text-[var(--muted)]">{result.model}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs text-[var(--muted)] mb-3">
        <div>
          <div className="text-[var(--foreground)] mono">{result.latencyMs ? `${result.latencyMs}ms` : "-"}</div>
          <div>latency</div>
        </div>
        <div>
          <div className="text-[var(--foreground)] mono">{typeof result.costUsd === "number" ? `$${result.costUsd.toFixed(6)}` : "-"}</div>
          <div>cost</div>
        </div>
        <div>
          <div className="text-[var(--foreground)] mono">{result.inputTokens ?? "-"}</div>
          <div>in tokens</div>
        </div>
        <div>
          <div className="text-[var(--foreground)] mono">{result.outputTokens ?? "-"}</div>
          <div>out tokens</div>
        </div>
      </div>
      {result.status === "ok" ? (
        <div className="mono text-sm whitespace-pre-wrap break-words text-[var(--foreground)] flex-1">
          {result.response || <span className="text-[var(--muted)]">(empty)</span>}
        </div>
      ) : (
        <div className="text-sm">
          <span
            className="inline-block px-2 py-0.5 rounded text-xs mono mb-2"
            style={{
              background: result.status === "skipped" ? "var(--panel-2)" : "rgba(248,113,113,0.15)",
              color: result.status === "skipped" ? "var(--muted)" : "var(--bad)",
            }}
          >
            {result.status}
          </span>
          <div className="text-[var(--muted)] text-xs whitespace-pre-wrap break-words">{result.error}</div>
        </div>
      )}
    </div>
  );
}
