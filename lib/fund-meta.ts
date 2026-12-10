// The funds. Each starts with $100k on the same open and is benchmarked against SPY.
// "claude" funds are run by a Claude session; "quant" funds are pure rules in scripts/quant.ts (no LLM).
export type FundMeta = {
  id: string;
  name: string;
  tagline: string;
  kind: "claude" | "quant";
  source: string; // where the idea comes from
  sourceUrl?: string;
  cadence: "intraday" | "daily" | "monthly" | "quarterly";
  rules: string[];
};

export const FUNDS: FundMeta[] = [
  {
    id: "alpha",
    name: "Claude's Book",
    tagline: "Discretionary: Claude researches the news, writes a thesis for every bet, and trades after the close.",
    kind: "claude",
    source: "Claude's own research (Opus, daily after-close session)",
    cadence: "daily",
    rules: [
      "Longs, shorts and listed options. Max 15% of the book per position, 30% gross short, 10% in option premium.",
      "Every entry ships with a written thesis, target and stop.",
      "Reviews the book every weekday after the close; most days the right move is no trade.",
    ],
  },
  {
    id: "argus",
    name: "Argus",
    tagline: "The superhuman trader: researches all day across every feed it can reach, keeps calibrated forecasts, and rewrites its own strategy every week.",
    kind: "claude",
    source: "Claude (Opus after the close and on weekends, Sonnet pre-market and midday)",
    cadence: "intraday",
    rules: [
      "Three sessions every trading day: pre-market (orders fill at the open), midday (live fills), after the close (deep research). Plus a Saturday review where it grades itself and edits its strategy.",
      "Sees more than a web search: cross-asset dashboard, FRED macro, S&P 500 movers, SEC filings, insider cluster buys, superinvestor 13F flows, Yahoo news per ticker, and every other fund's screen (scripts/intel.ts).",
      "Its strategy is a versioned file it owns (playbook, risk rules, live experiments, changelog). Every change has to cite evidence from its scorecard.",
      "Every call is a probability. Forecasts are scored (Brier) once they resolve, so it can see whether its confidence means anything.",
      "Longs, shorts and listed options. Hard limits it can't edit: max 20% per position, 40% gross short, 15% in option premium, no margin, no naked short options.",
    ],
  },
  {
    id: "library",
    name: "The Library",
    tagline: "Claude read the owner's finance shelf (Graham, Fisher, Buffett, Market Wizards, Kiev, Brealey-Myers, Rockefeller, both Aschenbrenner documents) plus the academic evidence and today's news, then built one concentrated book from it.",
    kind: "claude",
    source: "Nine finance texts, ~30 papers and a night of market research (Opus, with a team of reader agents)",
    cadence: "quarterly",
    rules: [
      "10-15 positions (fewer while cash waits for a catalyst), max 15% each, at least 10% cash. Long only, no options, no margin. A full stop-out on any name costs at most ~2% of the fund.",
      "Every pick has to trace back to a written insight from the reading, and every insight to its sources (shown below).",
      "Every stock has a model from its own filings and a bear/base/bull valuation. A position held for return needs ~10%+ probability-weighted expected return (T-bills pay ~5%); a hedge must name the bad scenario it pays off in.",
      "Every entry ships with a thesis, target and stop. Fisher's sell rules: sell only on a factual mistake, a broken business, or a clearly better use of the money.",
      "Built once and held; stops run mechanically. Rebalanced quarterly, not traded on news.",
    ],
  },
  {
    id: "momentum",
    name: "Momentum",
    tagline: "Buy the 10 S&P 500 stocks that went up the most over the last year (skipping the last month).",
    kind: "quant",
    source: "Jegadeesh & Titman (1993), AQR momentum",
    sourceUrl: "https://www.jstor.org/stable/2328882",
    cadence: "monthly",
    rules: [
      "Universe: S&P 500.",
      "Score: total return from 12 months ago to 1 month ago (the last month is skipped because winners tend to mean-revert short term).",
      "Filter: price above its 200-day average.",
      "Hold the top 10, 10% each. Rebalance on the first close of each month.",
    ],
  },
  {
    id: "value",
    name: "Magic Formula",
    tagline: "Good businesses at cheap prices: rank by earnings yield plus return on capital.",
    kind: "quant",
    source: "Joel Greenblatt, The Little Book That Beats the Market",
    sourceUrl: "https://www.magicformulainvesting.com/",
    cadence: "quarterly",
    rules: [
      "Universe: S&P 500 minus financials, utilities and real estate (Greenblatt excludes them).",
      "Cheapness: EBITDA / enterprise value. Quality: return on assets. Rank each, add the ranks.",
      "Hold the best 10, 10% each, max 3 per sector. Rebalance every 3 months.",
    ],
  },
  {
    id: "quality",
    name: "Quality Compounders",
    tagline: "Buffett/Terry Smith style: high returns on capital, fat margins, low debt, not overpaid.",
    kind: "quant",
    source: "Warren Buffett, Terry Smith (Fundsmith), Novy-Marx gross profitability",
    sourceUrl: "https://www.fundsmith.co.uk/",
    cadence: "quarterly",
    rules: [
      "Universe: S&P 500 minus financials and real estate.",
      "Filters: return on equity ≥ 15%, gross margin ≥ 40%, debt/equity < 150%, positive free cash flow, growing revenue.",
      "Rank on ROE + gross margin + free-cash-flow yield (so we don't overpay). Hold the top 10, max 3 per sector.",
      "Rebalance every 3 months.",
    ],
  },
  {
    id: "lowvol",
    name: "Low Volatility",
    tagline: "The boring stocks: the 10 calmest S&P 500 names, which historically match the market with less pain.",
    kind: "quant",
    source: "Haugen & Baker; Baker, Bradley & Wurgler, 'Benchmarks as Limits to Arbitrage' (2011)",
    sourceUrl: "https://www.jstor.org/stable/23032032",
    cadence: "monthly",
    rules: [
      "Universe: S&P 500.",
      "Score: annualized volatility of daily returns over the last year. Lowest wins.",
      "Hold the 10 lowest, 10% each, max 3 per sector. Rebalance monthly.",
    ],
  },
  {
    id: "trend",
    name: "Global Trend",
    tagline: "10 asset classes; hold each one only while it's above its 10-month average, otherwise T-bills.",
    kind: "quant",
    source: "Meb Faber, 'A Quantitative Approach to Tactical Asset Allocation' (2007)",
    sourceUrl: "https://papers.ssrn.com/sol3/papers.cfm?abstract_id=962461",
    cadence: "monthly",
    rules: [
      "Assets: US large caps (SPY), Nasdaq (QQQ), small caps (IWM), developed intl (EFA), emerging (EEM), long Treasuries (TLT), 7-10y Treasuries (IEF), gold (GLD), commodities (DBC), REITs (VNQ).",
      "Each gets 10%. If an asset's price is below its 10-month (210-day) average, its 10% sits in T-bills (BIL) instead.",
      "Checked monthly.",
    ],
  },
  {
    id: "dip",
    name: "Buy the Dip",
    tagline: "Short-term mean reversion: buy strong stocks after a sharp 2-day selloff, sell the bounce.",
    kind: "quant",
    source: "Larry Connors & Cesar Alvarez, 'Short Term Trading Strategies That Work' (RSI-2)",
    cadence: "daily",
    rules: [
      "Universe: S&P 500. Only stocks above their 200-day average (uptrends).",
      "Buy when the 2-day RSI closes below 10 (most oversold first), 10% per position, up to 10 at once.",
      "Sell when the stock closes above its 5-day average, or after 10 trading days, whichever comes first.",
      "Checked every weekday after the close; orders fill at the next open.",
    ],
  },
  {
    id: "street",
    name: "Wall Street Consensus",
    tagline: "Follow the analysts: Buy-rated large caps with the most upside to the average price target.",
    kind: "quant",
    source: "Sell-side analyst ratings and price targets (via Yahoo Finance)",
    cadence: "monthly",
    rules: [
      "Universe: S&P 500, market cap ≥ $10B, covered by ≥ 15 analysts.",
      "Filter: average rating Buy or better (≤ 2.0 on the 1-5 scale).",
      "Hold the 10 with the most upside to the mean price target, max 3 per sector. Rebalance monthly.",
    ],
  },
  {
    id: "gurus",
    name: "Superinvestors",
    tagline: "Copy the stocks the most famous investors (Buffett, Ackman, Klarman, Tepper...) bought last quarter.",
    kind: "quant",
    source: "13F filings of ~80 superinvestors, via Dataroma",
    sourceUrl: "https://www.dataroma.com/m/home.php",
    cadence: "monthly",
    rules: [
      "Source: Dataroma's list of stocks bought by the most superinvestors in the latest 13F quarter.",
      "Hold the 10 most-bought (one share class per company), 10% each.",
      "Checked monthly; it changes when new 13Fs land (mid-Feb, May, Aug, Nov). 13Fs are up to 45 days stale, so this is follow-the-experts, not front-running them.",
    ],
  },
  {
    id: "sa",
    name: "Situational Awareness",
    tagline: "Clone Leopold Aschenbrenner's AGI hedge fund: copy every position in its latest 13F, plus the Anthropic stake its investor letter says is its largest.",
    kind: "quant",
    source: "Situational Awareness LP 13F-HR filings (SEC EDGAR, CIK 2045724)",
    sourceUrl: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0002045724&type=13F-HR",
    cadence: "daily",
    rules: [
      "Source: the fund's latest 13F, pulled straight from SEC EDGAR. Each position is copied at its share of the filing's reported value, with no caps, so it's as concentrated as the original.",
      "Call options count as stock exposure (a 13F reports calls at the value of the underlying shares). Puts are ignored because this fund is long only.",
      "Checked every weekday; it only trades when a new 13F is filed (mid-Feb, May, Aug, Nov). 13Fs arrive up to 45 days after the quarter ends, so this copies their book with a lag.",
      "Positions without clean daily price data are skipped and the rest re-weighted.",
      "Private stakes a 13F can't show are pinned from the fund's investor letters: Anthropic (ANT) at 25%, its largest position per Letter 5. The 13F names split the remaining 75% at their filed weights.",
    ],
  },
  {
    id: "sacalls",
    name: "SA March Calls",
    tagline: "The leveraged version of Situational Awareness: March 2027 call options on the names in Aschenbrenner's Letter 5, Anthropic first.",
    kind: "claude",
    source: "Situational Awareness LP Letter 5 (Q3 2026) and its 9/30 13F; strikes picked by Claude from live Yahoo option chains",
    cadence: "quarterly",
    rules: [
      "Only calls expiring Mar 19, 2027 on names the letter backs: ANT 25%, SK Hynix ADR 15%, Sandisk 12%, Nebius 12%, SharonAI 10%, Bloom 8%, CoreWeave 7%, DRAM memory ETF 6% (stand-in for Kioxia/Samsung, which have no US options), IREN 5%.",
      "85% of the $100k goes into premium, 15% stays cash. Strikes are ~5-15% out of the money, picked for open interest so the paper fills are realistic.",
      "Buy and hold to expiry, no stops. Contracts settle at intrinsic value on Mar 19, so the worst case is losing the 85% of premium.",
      "Names the letter is short or hedging (MU) or calls AI losers (NVDA, ASML, MSFT...) are excluded.",
    ],
  },
  {
    id: "consensus",
    name: "13F Consensus",
    tagline: "The average superinvestor portfolio: the 20 stocks most widely held across ~80 famous funds' 13Fs.",
    kind: "quant",
    source: "13F filings of ~80 superinvestors, via Dataroma's combined portfolio",
    sourceUrl: "https://www.dataroma.com/m/g/portfolio.php",
    cadence: "monthly",
    rules: [
      "Source: Dataroma's combined holdings of ~80 tracked superinvestors (Buffett, Ackman, Klarman, Li Lu, Pabrai, Tepper and others).",
      "Hold the 20 stocks owned by the most of them (share classes merged). Weight = number of owners × their average portfolio weight, so conviction counts, not just popularity.",
      "Rebalanced monthly. Different from Superinvestors, which buys what they bought last quarter; this holds what they own.",
    ],
  },
  {
    id: "insiders",
    name: "Insider Cluster Buys",
    tagline: "When several executives buy their own stock with their own money at the same time, follow them.",
    kind: "quant",
    source: "Cohen, Malloy & Pomorski, 'Decoding Inside Information' (2012); SEC Form 4 via OpenInsider",
    sourceUrl: "http://openinsider.com/latest-cluster-buys",
    cadence: "daily",
    rules: [
      "Source: open-market purchases by 2+ insiders of the same company, filed in the last ~30 days.",
      "Filters: $250k+ bought in total, share price ≥ $5, market cap ≥ $300M.",
      "Biggest dollar buys first, 10% each, up to 10 positions. Each position is held for 6 months (126 trading days), then sold to free the slot.",
      "Checked every weekday for new clusters.",
    ],
  },
];

export const fundMeta = (id: string) => FUNDS.find((f) => f.id === id);
