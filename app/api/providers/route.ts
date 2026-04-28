import { NextResponse } from "next/server";
import { getProviders } from "@/lib/providers";
import { getPricing } from "@/lib/pricing";

export const runtime = "nodejs";

export async function GET() {
  const providers = getProviders().map((p) => ({
    id: p.id,
    label: p.label,
    model: p.model,
    configured: p.configured,
    pricing: getPricing(p.id),
  }));
  return NextResponse.json({ providers });
}
