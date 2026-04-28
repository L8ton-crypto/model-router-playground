import { neon } from "@neondatabase/serverless";

let initialised = false;

export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return neon(url);
}

export async function ensureDb() {
  if (initialised) return;
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS mr_runs (
      id SERIAL PRIMARY KEY,
      prompt TEXT NOT NULL,
      budget_usd NUMERIC,
      total_cost_usd NUMERIC,
      total_latency_ms INTEGER,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS mr_results (
      id SERIAL PRIMARY KEY,
      run_id INTEGER REFERENCES mr_runs(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      model TEXT NOT NULL,
      response TEXT,
      input_tokens INTEGER,
      output_tokens INTEGER,
      cost_usd NUMERIC,
      latency_ms INTEGER,
      error TEXT,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_mr_results_run_id ON mr_results(run_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_mr_runs_created_at ON mr_runs(created_at DESC)`;
  await sql`
    CREATE TABLE IF NOT EXISTS mr_rate_limits (
      ip TEXT NOT NULL,
      window_start TIMESTAMPTZ NOT NULL,
      hits INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (ip, window_start)
    )
  `;
  initialised = true;
}

const RATE_LIMIT_HITS = 30;

export async function checkRateLimit(ip: string): Promise<{ allowed: boolean; remaining: number }> {
  if (!ip) return { allowed: true, remaining: RATE_LIMIT_HITS };
  const max = Number(process.env.RATE_LIMIT_HITS || RATE_LIMIT_HITS) || RATE_LIMIT_HITS;
  const sql = getSql();
  await sql`DELETE FROM mr_rate_limits WHERE window_start < NOW() - INTERVAL '60 minutes'`;
  const rows = await sql`
    INSERT INTO mr_rate_limits (ip, window_start, hits)
    VALUES (${ip}, date_trunc('hour', NOW()), 1)
    ON CONFLICT (ip, window_start)
    DO UPDATE SET hits = mr_rate_limits.hits + 1
    RETURNING hits
  `;
  const hits = Number(rows[0]?.hits ?? 1);
  return { allowed: hits <= max, remaining: Math.max(0, max - hits) };
}
