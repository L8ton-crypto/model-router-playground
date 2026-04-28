import { NextResponse } from "next/server";
import { getRouterSnippet } from "@/lib/snippet";

export const runtime = "nodejs";

export async function GET() {
  return new NextResponse(getRouterSnippet(), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
