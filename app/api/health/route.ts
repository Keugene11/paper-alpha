import { NextResponse } from "next/server";
import { health } from "@/lib/health";

export const dynamic = "force-dynamic";

// 200 when the daily run is keeping up, 503 when it has missed 2+ weekdays (point an uptime monitor here).
export function GET() {
  const h = health();
  return NextResponse.json(h, { status: h.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
