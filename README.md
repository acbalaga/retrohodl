<div align="center">

<a href="https://retrohodl.xyz"><img src="public/og.png" alt="RetroHODL: DCA, break-even and drawdown. Plain arithmetic on your own numbers." width="720"></a>

# RetroHODL

**Hindsight tools for crypto, on a CRT screen.**

[![Astro 7](https://img.shields.io/badge/Astro-7-ffb000?style=flat-square&labelColor=12160f&logo=astro&logoColor=white)](https://astro.build)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-ffb000?style=flat-square&labelColor=12160f&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-ffb000?style=flat-square&labelColor=12160f&logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Tested with Vitest](https://img.shields.io/badge/tested_with-Vitest-3dff7a?style=flat-square&labelColor=12160f&logo=vitest&logoColor=white)](https://vitest.dev)

[Website](https://retrohodl.xyz) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Price data](#price-data) · [Deploy](DEPLOY.md)

</div>

---

RetroHODL answers questions about the past: what a position would be worth today, how far it fell along the way, and what price gets you back to even after fees. It makes no forecasts and has no rankings, accounts or wallets.

> [!NOTE]
> Hindsight is free. This is not financial advice.

## Tools

| Tool | Path | What it does |
|---|---|---|
| **What If I Held** | `/what-if-i-held/` | Pick a coin, buy date and USD amount. Shows value today, multiple, peak, max drawdown and a chart. |
| **DCA Plan** | `/calculator/` | Average cost, fees paid and profit or loss at a final price. |
| **Break-even** | `/calculator/?tab=be` | The sell price that covers buy and sell fees, plus a target gain. |
| **Drawdown** | `/calculator/?tab=dd` | What a given fall leaves you with, and the gain needed to recover. |
| **Lab** | `/lab/` | Small experiments on the same price history. Empty for now. |

The three calculators do arithmetic on the numbers you type and use no market prices. What If I Held covers BTC, ETH, SOL, XRP, ADA, DOGE and LTC.

<table>
  <tr>
    <td width="50%"><img src="docs/images/what-if-i-held.png" alt="What If I Held: 100 USD of BTC bought on 2021-11-10, with value today, multiple, peak and max drawdown"></td>
    <td width="50%"><img src="docs/images/calculator.png" alt="DCA Plan calculator: amount per period, fee, and profit or loss at the final price"></td>
  </tr>
  <tr>
    <td align="center"><em>What If I Held</em></td>
    <td align="center"><em>DCA Plan</em></td>
  </tr>
</table>

### Privacy and share links

- Tool state lives in URL query parameters, for example `/what-if-i-held/?coin=btc&date=2021-11-10&usd=100`. Anyone with the link sees the values in it.
- The app sets no cookies and uses no browser storage.
- Page visits are counted with Cloudflare Web Analytics, which is cookieless.

## Quick start

You need Node.js 22.23.4 or later. The version is pinned in [`.nvmrc`](.nvmrc).

```bash
git clone https://github.com/acbalaga/retrohodl.git
cd retrohodl
nvm use
npm ci
npm run dev
```

The dev server does not serve `/api/prices`. To run the whole site, build it and start the Worker locally:

```bash
npm run build
npx wrangler dev
```

Then open <http://localhost:8787>. No API keys are needed.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Astro dev server, pages only |
| `npm test` | Vitest suite |
| `npm run check` | Astro and TypeScript diagnostics |
| `npm run lint:copy` | Fails on em dashes and on advice or forecast wording in user-facing copy |
| `npm run build` | Copy check, tests, type check, then build to `dist/` |
| `npm run images` | Re-renders the social card and icons from their SVG sources |
| `node scripts/backfill.mjs` | Refreshes the committed price history |

## How it works

One Cloudflare Worker serves the static site, answers the price API and runs a daily cron.

```mermaid
flowchart LR
  B[Browser] -->|pages| A[Static assets]
  B -->|"/api/prices"| W[Worker]
  W -->|price history| A
  W -->|recent closes| K[(Workers KV)]
  C["Daily cron, 01:20 UTC"] -->|write| K
  X[Bitstamp OHLC API] --> C
```

```text
src/
  lib/         Pure calculation, parsing and formatting. No DOM.
  scripts/     Browser code for each tool
  components/  Astro components
  pages/       Hub, tools and 404
  styles/      Design tokens, layout and CRT effects
worker/        Price API and daily cron
public/data/   Committed price history
scripts/       Backfill, copy check and image rendering
tests/         Vitest suite
```

## Price data

Prices are daily USD closes from the [Bitstamp public API](https://www.bitstamp.net/api/), using the 00:00 to 24:00 UTC candle. Results ignore fees, slippage and tax.

| Coin | First close |
|---|---|
| BTC | 2011-08-18 |
| XRP | 2016-12-16 |
| LTC | 2017-06-16 |
| ETH | 2017-08-16 |
| ADA | 2021-11-17 |
| SOL | 2022-08-18 |
| DOGE | 2022-12-21 |

`GET /api/prices?coin=btc` returns `{ coin, start, closes, asOf }`. It joins the committed history with recent closes from KV and is cached at the edge for 6 hours. If the cron stops, the last good series keeps serving and the page shows its "Data as of" date.

The cron re-reads the last 90 days on each run and keeps every close, so the committed history needs no routine refresh. If the cron is down for longer than that, run `node scripts/backfill.mjs`, commit the result and redeploy.

<details>
<summary><strong>Why Bitstamp, and what was left out</strong></summary>

<br>

- **Terms:** Bitstamp's API documentation states that it "allows the incorporation and redistribution of our exchange data for commercial purposes" (section "Commercial Use of Bitstamp's Exchange Data"). Checked 2026-12-19. Re-check if the site ever carries ads or sells data.
- **One source:** the backfill and the daily cron both use Bitstamp, so there is no seam between sources.
- **BNB:** dropped. Bitstamp lists it only from 2025-12-16, and the larger free exchange archives carry non-commercial and share-alike terms.
- **CoinGecko:** not used. Its free plan limits history to 365 days.
- **Proxied sandboxes:** run the backfill with `NODE_USE_ENV_PROXY=1`.

</details>

## Deploy

[DEPLOY.md](DEPLOY.md) covers the KV namespace, Workers Builds, custom domain, analytics and troubleshooting. A failing test or copy check stops the build.

The original v1 calculator spec is in [PLAN.md](PLAN.md).

## Out of scope

Live tickers, news, alerts, wallet connect, sign-in, forecasts, "best coin" lists, buy or sell wording, affiliate links, FX conversion, tax lots and staking yield.

## License

This repository does not have a license yet, so default copyright applies. The bundled fonts, VT323 and JetBrains Mono, are under the SIL Open Font License 1.1. See [`public/licenses/fonts.txt`](public/licenses/fonts.txt).
