import { NextResponse } from "next/server";
import { portfolioSeries, symbolSeries, RANGES, type Range } from "@/lib/series";
import { fundBook, fundData, KNOWN_SYMBOLS } from "@/lib/funds";

export const revalidate = 60;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const range = (u.searchParams.get("range") ?? "1D") as Range;
  if (!RANGES.includes(range)) return NextResponse.json({ error: "bad range" }, { status: 400 });
  // Only symbols the site actually shows, so this can't be used as an open Yahoo proxy.
  const symbol = u.searchParams.get("symbol");
  if (symbol && !KNOWN_SYMBOLS.has(symbol)) return NextResponse.json({ error: "unknown symbol" }, { status: 404 });
  const fund = u.searchParams.get("fund") ?? "alpha";
  if (!fundData(fund)) return NextResponse.json({ error: "bad fund" }, { status: 400 });
  try {
    const book = await fundBook(fund);
    const data = symbol ? await symbolSeries(symbol, range, book) : await portfolioSeries(range, book);
    return NextResponse.json(data, { headers: { "Cache-Control": "s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    console.error("series failed", { fund, symbol, range }, e);
    return NextResponse.json({ error: "market data unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
