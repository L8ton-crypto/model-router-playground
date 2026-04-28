import { NextRequest, NextResponse } from "next/server";
import { ensureDb, getSql } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const limit = Math.min(50, Math.max(1, Number(req.nextUrl.searchParams.get("limit") || 20)));
  try {
    await ensureDb();
    const sql = getSql();
    const rows = await sql`
      SELECT
        r.id,
        r.prompt,
        r.budget_usd,
        r.total_cost_usd,
        r.total_latency_ms,
        r.created_at,
        COALESCE(json_agg(json_build_object(
          'provider', res.provider,
          'model', res.model,
          'status', res.status,
          'cost_usd', res.cost_usd,
          'latency_ms', res.latency_ms,
          'output_tokens', res.output_tokens
        ) ORDER BY res.id) FILTER (WHERE res.id IS NOT NULL), '[]') AS results
      FROM mr_runs r
      LEFT JOIN mr_results res ON res.run_id = r.id
      GROUP BY r.id
      ORDER BY r.created_at DESC
      LIMIT ${limit}
    `;
    return NextResponse.json({ runs: rows });
  } catch (err) {
    console.error("history failed:", err);
    return NextResponse.json({ runs: [], error: "history unavailable" }, { status: 500 });
  }
}
