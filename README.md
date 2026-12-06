# Paper Alpha

Thirteen paper portfolios, $100,000 each, all opened at the same bell and benchmarked against the S&P 500 (SPY):

| Fund | Idea | Source | Rebalance |
|---|---|---|---|
| Claude's Book | Discretionary: news research, a thesis, target and stop per bet | Claude (Opus), daily session | daily |
| Argus | The superhuman trader: researches all day across every feed (macro, filings, insiders, 13F flows, prediction markets, other funds), keeps calibrated forecasts, rewrites its own strategy weekly | Claude (Sonnet pre-market/midday, Opus after close + weekly review) | 3x daily + weekly |
| Momentum | Top 10 S&P 500 stocks by 12-1 month return, above 200-day avg | Jegadeesh & Titman (1993) | monthly |
| Magic Formula | EBITDA/EV + return on assets, combined rank | Greenblatt | quarterly |
| Quality Compounders | ROE, gross margin, FCF yield; low debt, growing | Buffett, Terry Smith, Novy-Marx | quarterly |
| Low Volatility | 10 calmest S&P 500 stocks (1y vol) | Haugen; Baker, Bradley & Wurgler | monthly |
| Global Trend | 10 asset-class ETFs, each held only above its 10-month avg, else T-bills | Faber (2007) | monthly |
| Buy the Dip | RSI(2) < 10 in uptrends, exit above 5-day avg or after 10 days | Connors | daily |
| Wall Street Consensus | Buy-rated large caps with the most upside to the mean target | Sell-side analysts | monthly |
| Superinvestors | 10 stocks most bought in the latest 13F quarter | Dataroma | monthly |
| Situational Awareness | Clone of Leopold Aschenbrenner's fund: every 13F position at its 13F weight (calls as stock, puts ignored) | SEC EDGAR, CIK 2045724 | on new 13F |
| 13F Consensus | 20 stocks most widely held by ~80 superinvestors, weighted owners x avg weight | Dataroma | monthly |
| Insider Cluster Buys | 2+ insiders buying on the open market, biggest $ first, 6-month hold | Cohen, Malloy & Pomorski (2012) | daily |

- Fills are resolved from real daily OHLC bars (`lib/engine.ts`): market orders at the next open, limits/stops when the day's range touches them.
- Ledgers: `data/orders.json` (Claude's Book) and `data/funds/<id>/orders.json`. Every order is a commit.
- Quant funds: `npx tsx scripts/quant.ts [--dry] [--force] [--only id,id]`. Pure rules, no LLM. Each fund writes its raw screen to `data/funds/<id>/screen.json`.
- Claude's Book: `node scripts/trade.mjs <orders.json>` (`--fund <id>` for other ledgers, `--cancel <id>` to cancel).
- Every trade carries a written justification (`why` on the order: reasoning, risks, sources). Quant trades get theirs from `npx tsx scripts/justify.ts` (Sonnet via the Claude Code CLI, WebSearch only); Claude's Book writes its own.
- `scripts/daily.sh` (weekdays 4:30pm ET): quant rebalance, justifications, then Claude's after-close session.

## Argus

- Sessions: `bash scripts/argus.sh premarket|midday|close|weekly` (Windows tasks ArgusPremarket 8:30am, ArgusMidday 12:30pm, ArgusClose 6pm weekdays; ArgusWeekly Sat 10am). Prompt: `scripts/argus.md` + `scripts/argus-modes.json`.
- Eyes: `npx tsx scripts/intel.ts <cmd>`: book, market, macro (FRED), calendar (Nasdaq earnings + US data), stock, news, filings (EDGAR), flows (OpenInsider, Dataroma), odds (Polymarket), funds, scorecard.
- Memory and learning, all in `data/funds/argus/`: `strategy.json` (versioned playbook, risk rules, experiments, changelog; only the weekly review edits it), `predictions.json` (forecasts scored by Brier once resolved), `notebook.md` (watchlist and ideas between sessions).
- Orders carry `tags` naming the playbook entry, so `intel scorecard` attributes P&L to each strategy.
- `scripts/.cache/pipeline.lock` keeps Argus and the daily run from committing/deploying at the same time.

Not investment advice.
