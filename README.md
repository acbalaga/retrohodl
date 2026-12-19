# retrohodl.xyz

A small hub of hindsight crypto tools on one Cloudflare Worker (static assets plus a small API and a daily cron). It only explains the past: no forecasts, no rankings, no accounts, no wallets.

| Path | What it is |
|---|---|
| `/` | Hub |
| `/what-if-i-held/` | Pick a coin, buy date and amount. Value today, multiple, peak, max drawdown, chart. USD only. |
| `/calculator/` | DCA Plan, Break-even and Drawdown calculators. Arithmetic on typed numbers, no prices. Spec: [PLAN.md](PLAN.md) |
| `/lab/` | Experiments that have shipped (`src/lib/lab.ts`). Empty for now. |

Share state lives in URL query params only. No cookies, no browser storage. Page visits are counted with Cloudflare Web Analytics.

## Develop

```bash
nvm use            # Node 22.23.4 (.nvmrc)
npm install
npm run dev        # Astro dev server (static pages only; /api/prices is not served here)
npm test           # Vitest
npm run build      # copy check + tests + astro check + build, outputs to dist/
npx wrangler dev                # full local run: assets, /api/prices and the cron (needs a built dist/)
```

`npm run images` re-renders `og.png`, `apple-touch-icon.png` and `favicon-32.png` from the SVG sources.

## Price data

Daily USD closes for BTC, ETH, SOL, XRP, ADA, DOGE and LTC. A close is the 00:00 UTC to 24:00 UTC daily candle's close.

- **Source:** Bitstamp public OHLC API, `https://www.bitstamp.net/api/v2/ohlc/<pair>/?step=86400`.
- **Terms:** Bitstamp's API documentation states that it "allows the incorporation and redistribution of our exchange data for commercial purposes" (<https://www.bitstamp.net/api/>, section "Commercial Use of Bitstamp's Exchange Data"). Checked 2026-12-19. Re-check if the site ever carries ads or sells data.
- **Backfill:** `node scripts/backfill.mjs` writes `public/data/prices/<coin>.json` (start date plus an array of closes). Committed. Re-running overwrites with the latest history. In a proxied sandbox run it with `NODE_USE_ENV_PROXY=1`.
- **Daily append:** the same Worker's Cron Trigger (`scheduled` handler in `worker/index.ts`, 01:20 UTC) writes the last 30 closed days per coin to Workers KV (`recent:<coin>`). Same source, so there is no seam between sources.
- **Read endpoint:** `GET /api/prices?coin=btc` in `worker/index.ts` merges backfill and KV, caches at the edge for 6 hours. If the cron stops, the last good series keeps serving and the page shows "Data as of".
- **No API key anywhere.** Browsers call only `/api/prices` on this origin.
- **First days of data:** BTC 2011-08-18, XRP 2016-12-16, LTC 2017-06-16, ETH 2017-08-16, ADA 2021-11-17, SOL 2022-08-18, DOGE 2022-12-21. BNB was dropped: Bitstamp lists it only from 2025-12-16, and the larger free exchange archives carry non-commercial and share-alike terms.
- CoinGecko's free plan limits history to 365 days, so it is not used.

## Deploy

See [DEPLOY.md](DEPLOY.md).

## Out of scope

Live tickers, news, alerts, wallet connect, sign-in, forecasts, "best coin" lists, buy or sell wording, affiliate links, FX conversion, tax lots, staking yield.
