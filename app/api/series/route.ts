import { NextResponse } from "next/server";
import { portfolioSeries, symbolSeries, RANGES, type Range } from "@/lib/series";
import { fundBook, fundData } from "@/lib/funds";

export const revalidate = 60;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const range = (u.searchParams.get("range") ?? "1D") as Range;
  if (!RANGES.includes(range)) return NextResponse.json({ error: "bad range" }, { status: 400 });
  const symbol = u.searchParams.get("symbol");
  if (symbol && !/^[A-Z0-9.\-^]{1,24}$/.test(symbol)) return NextResponse.json({ error: "bad symbol" }, { status: 400 });
  const fund = u.searchParams.get("fund") ?? "alpha";
  if (!fundData(fund)) return NextResponse.json({ error: "bad fund" }, { status: 400 });
  const book = await fundBook(fund);
  const data = symbol ? await symbolSeries(symbol, range, book) : await portfolioSeries(range, book);
  return NextResponse.json(data, { headers: { "Cache-Control": "s-maxage=60, stale-while-revalidate=300" } });
}
