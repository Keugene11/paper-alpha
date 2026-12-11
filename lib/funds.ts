// Every fund's ledger, journal and latest screen, imported statically so Vercel bundles them.
import { computeBook, prepare, parseOption, BENCHMARK, type Order, type Book } from "./engine";
import { FUNDS, type FundMeta } from "./fund-meta";
import alphaOrders from "@/data/orders.json";
import alphaJournal from "@/data/journal.json";
import argusO from "@/data/funds/argus/orders.json";
import argusJ from "@/data/funds/argus/journal.json";
import argusStrategy from "@/data/funds/argus/strategy.json";
import argusPredictions from "@/data/funds/argus/predictions.json";
import libraryO from "@/data/funds/library/orders.json";
import libraryJ from "@/data/funds/library/journal.json";
import libraryR from "@/data/funds/library/research.json";
import momentumO from "@/data/funds/momentum/orders.json";
import momentumJ from "@/data/funds/momentum/journal.json";
import momentumS from "@/data/funds/momentum/screen.json";
import valueO from "@/data/funds/value/orders.json";
import valueJ from "@/data/funds/value/journal.json";
import valueS from "@/data/funds/value/screen.json";
import qualityO from "@/data/funds/quality/orders.json";
import qualityJ from "@/data/funds/quality/journal.json";
import qualityS from "@/data/funds/quality/screen.json";
import lowvolO from "@/data/funds/lowvol/orders.json";
import lowvolJ from "@/data/funds/lowvol/journal.json";
import lowvolS from "@/data/funds/lowvol/screen.json";
import trendO from "@/data/funds/trend/orders.json";
import trendJ from "@/data/funds/trend/journal.json";
import trendS from "@/data/funds/trend/screen.json";
import dipO from "@/data/funds/dip/orders.json";
import dipJ from "@/data/funds/dip/journal.json";
import dipS from "@/data/funds/dip/screen.json";
import streetO from "@/data/funds/street/orders.json";
import streetJ from "@/data/funds/street/journal.json";
import streetS from "@/data/funds/street/screen.json";
import gurusO from "@/data/funds/gurus/orders.json";
import gurusJ from "@/data/funds/gurus/journal.json";
import gurusS from "@/data/funds/gurus/screen.json";
import insidersO from "@/data/funds/insiders/orders.json";
import insidersJ from "@/data/funds/insiders/journal.json";
import insidersS from "@/data/funds/insiders/screen.json";
import saO from "@/data/funds/sa/orders.json";
import saJ from "@/data/funds/sa/journal.json";
import saS from "@/data/funds/sa/screen.json";
import sacallsO from "@/data/funds/sacalls/orders.json";
import sacallsJ from "@/data/funds/sacalls/journal.json";
import kullamagiO from "@/data/funds/kullamagi/orders.json";
import kullamagiJ from "@/data/funds/kullamagi/journal.json";
import kullamagiS from "@/data/funds/kullamagi/screen.json";
import kullamagiN from "@/data/funds/kullamagi/notes.json";
import consensusO from "@/data/funds/consensus/orders.json";
import consensusJ from "@/data/funds/consensus/journal.json";
import consensusS from "@/data/funds/consensus/screen.json";
import momentumD from "@/data/funds/momentum/desk.json";
import lowvolD from "@/data/funds/lowvol/desk.json";
import valueD from "@/data/funds/value/desk.json";
import qualityD from "@/data/funds/quality/desk.json";
import streetD from "@/data/funds/street/desk.json";
import trendD from "@/data/funds/trend/desk.json";
import dipD from "@/data/funds/dip/desk.json";
import gurusD from "@/data/funds/gurus/desk.json";
import consensusD from "@/data/funds/consensus/desk.json";
import insidersD from "@/data/funds/insiders/desk.json";
import saD from "@/data/funds/sa/desk.json";
import kullamagiD from "@/data/funds/kullamagi/desk.json";
import libraryD from "@/data/funds/library/desk.json";
import sacallsD from "@/data/funds/sacalls/desk.json";
import type { Desk } from "./desk";

export type Journal = { date: string; title: string; body: string[] }[];
export type Screen = { asOf: string; title: string; columns: string[]; rows: { symbol: string; name: string; cells: string[]; picked: boolean }[] };
export type Strategy = {
  version: number;
  updated: string;
  mandate: string;
  principles: string[];
  playbook: { name: string; rule: string }[];
  riskRules: string[];
  experiments: { id: string; hypothesis: string; started: string; measure: string; status: string; result?: string }[];
  changelog: { date: string; version: number; change: string; why: string }[];
};
/** A forecast Argus made. `outcome` is filled in when it resolves (true = happened). */
export type Prediction = { id: string; made: string; claim: string; p: number; resolveBy: string; tags?: string[]; outcome?: boolean; resolvedOn?: string; note?: string };
/** The Library fund's research trail (data/funds/library/research.json). */
export type Research = {
  intro: string;
  books: { id: string; title: string; author: string; takeaway: string; ideas: string[]; shaped: string }[];
  papers: { id: string; short: string; cite: string; url: string; finding: string; implication: string }[];
  world?: { id: string; title: string; body: string; sources: { title: string; url: string }[] }[];
  insights: { id: string; title: string; body: string; from: string[] }[];
  picks: { symbol: string; weight: string; insights: string[]; why: string }[];
  passed: { symbol: string; why: string }[];
};
/** Reading notes behind a fund (data/funds/<id>/notes.json). */
export type Notes = { source: string; sections: { title: string; points: string[] }[] };
type Data = { orders: Order[]; journal: Journal; screen?: Screen; strategy?: Strategy; predictions?: Prediction[]; research?: Research; notes?: Notes; desk?: Desk };

const DATA: Record<string, Data> = {
  alpha: { orders: alphaOrders as Order[], journal: alphaJournal as Journal },
  argus: { orders: argusO as Order[], journal: argusJ as Journal, strategy: argusStrategy as Strategy, predictions: argusPredictions as Prediction[] },
  library: { orders: libraryO as Order[], journal: libraryJ as Journal, research: libraryR as Research },
  momentum: { orders: momentumO as Order[], journal: momentumJ as Journal, screen: momentumS as Screen },
  value: { orders: valueO as Order[], journal: valueJ as Journal, screen: valueS as Screen },
  quality: { orders: qualityO as Order[], journal: qualityJ as Journal, screen: qualityS as Screen },
  lowvol: { orders: lowvolO as Order[], journal: lowvolJ as Journal, screen: lowvolS as Screen },
  trend: { orders: trendO as Order[], journal: trendJ as Journal, screen: trendS as Screen },
  dip: { orders: dipO as Order[], journal: dipJ as Journal, screen: dipS as Screen },
  street: { orders: streetO as Order[], journal: streetJ as Journal, screen: streetS as Screen },
  gurus: { orders: gurusO as Order[], journal: gurusJ as Journal, screen: gurusS as Screen },
  insiders: { orders: insidersO as Order[], journal: insidersJ as Journal, screen: insidersS as Screen },
  sa: { orders: saO as Order[], journal: saJ as Journal, screen: saS as Screen },
  sacalls: { orders: sacallsO as Order[], journal: sacallsJ as Journal },
  kullamagi: { orders: kullamagiO as Order[], journal: kullamagiJ as Journal, screen: kullamagiS as Screen, notes: kullamagiN as Notes },
  consensus: { orders: consensusO as Order[], journal: consensusJ as Journal, screen: consensusS as Screen },
};

const DESKS: Record<string, Desk> = { momentum: momentumD, lowvol: lowvolD, value: valueD, quality: qualityD, street: streetD, trend: trendD, dip: dipD, gurus: gurusD, consensus: consensusD, insiders: insidersD, sa: saD, kullamagi: kullamagiD, library: libraryD, sacalls: sacallsD } as unknown as Record<string, Desk>;
for (const [id, d] of Object.entries(DESKS)) DATA[id].desk = d;

export { FUNDS, type FundMeta };
export const fundData = (id: string): Data | undefined => (Object.hasOwn(DATA, id) ? DATA[id] : undefined);
export const fundBook = (id: string): Promise<Book> => computeBook(prepare(fundData(id)?.orders ?? []));

/** Every symbol the site has a reason to show: ledgers (plus option underlyings), screens and the benchmark.
 *  Stock pages and the chart API only serve these, so the site can't be used as an open Yahoo proxy. */
export const KNOWN_SYMBOLS: ReadonlySet<string> = new Set([
  BENCHMARK,
  ...Object.values(DATA).flatMap((d) => [
    ...d.orders.flatMap((o) => [o.symbol, parseOption(o.symbol)?.underlying ?? o.symbol]),
    ...(d.screen?.rows ?? []).map((r) => r.symbol),
  ]),
]);
