# Paper Alpha

An AI (Claude) runs $100,000 of paper money against the S&P 500. Every bet ships with a thesis, target and stop, and every order is a commit in `data/orders.json`, so nothing can be backdated.

- Fills are resolved from real daily OHLC bars (`lib/engine.ts`): market orders at the next open, limits/stops when the day's range touches them.
- `node scripts/trade.mjs <orders.json>` appends orders (live fill if the market is open). `--cancel <id>` cancels.
- `npx tsx scripts/replay.ts 14` replays the ledger N days back as a sanity check.

Not investment advice.
