import { NextResponse } from "next/server";
import { portfolioSeries, symbolSeries, RANGES, type Range } from "@/lib/series";

export const revalidate = 60;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const range = (u.searchParams.get("range") ?? "1D") as Range;
  if (!RANGES.includes(range)) return NextResponse.json({ error: "bad range" }, { status: 400 });
  const symbol = u.searchParams.get("symbol");
  if (symbol && !/^[A-Z0-9.\-^]{1,24}$/.test(symbol)) return NextResponse.json({ error: "bad symbol" }, { status: 400 });
  const data = symbol ? await symbolSeries(symbol, range) : await portfolioSeries(range);
  return NextResponse.json(data, { headers: { "Cache-Control": "s-maxage=60, stale-while-revalidate=300" } });
}
