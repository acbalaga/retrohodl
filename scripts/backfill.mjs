// One-time price history backfill from Bitstamp daily OHLC (USD pairs).
// Source terms: Bitstamp's API docs allow incorporating and redistributing its exchange data
// (https://www.bitstamp.net/api/, "Commercial Use of Bitstamp's Exchange Data").
// Writes public/data/prices/<coin>.json as { coin, pair, source, start, closes[] }.
// closes[i] is the close of day (start + i), UTC. Days with no candle repeat the previous close.
// Usage: node scripts/backfill.mjs [coin ...]   (default: all coins)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const COINS = {
  btc: { pair: "btcusd", first: "2011-08-01" },
  eth: { pair: "ethusd", first: "2017-08-01" },
  sol: { pair: "solusd", first: "2022-08-01" },
  xrp: { pair: "xrpusd", first: "2016-12-01" },
  ada: { pair: "adausd", first: "2021-11-01" },
  doge: { pair: "dogeusd", first: "2022-12-01" },
  ltc: { pair: "ltcusd", first: "2017-06-01" },
};
const DAY = 86400;
const outDir = join(process.cwd(), "public/data/prices");
const iso = (ts) => new Date(ts * 1000).toISOString().slice(0, 10);

async function fetchOhlc(pair, start) {
  const url = `https://www.bitstamp.net/api/v2/ohlc/${pair}/?step=${DAY}&limit=1000&start=${start}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url);
    if (res.ok) return (await res.json()).data.ohlc;
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  throw new Error(`Bitstamp request failed: ${url}`);
}

const todayTs = Math.floor(Date.now() / 1000 / DAY) * DAY; // exclude today's incomplete candle
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(COINS);
mkdirSync(outDir, { recursive: true });

for (const coin of wanted) {
  const { pair, first } = COINS[coin];
  const byDay = new Map();
  let cursor = Math.floor(Date.parse(first) / 1000);
  while (cursor < todayTs) {
    const rows = await fetchOhlc(pair, cursor);
    if (!rows.length) break;
    for (const r of rows) {
      const ts = Number(r.timestamp);
      if (ts < todayTs) byDay.set(ts, Number(r.close));
    }
    const last = Number(rows[rows.length - 1].timestamp);
    if (last <= cursor && rows.length < 1000) break;
    cursor = last + DAY;
    await new Promise((r) => setTimeout(r, 250));
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  if (!days.length) throw new Error(`${coin}: no data`);
  const startTs = days[0];
  const endTs = days[days.length - 1];
  const closes = [];
  let filled = 0;
  for (let ts = startTs, prev = null; ts <= endTs; ts += DAY) {
    if (byDay.has(ts)) prev = byDay.get(ts);
    else filled++;
    closes.push(prev);
  }
  if (closes.some((c) => !(c > 0))) throw new Error(`${coin}: non-positive close`);
  const body = { coin, pair: pair.toUpperCase().replace("USD", "/USD"), source: "Bitstamp", start: iso(startTs), closes };
  writeFileSync(join(outDir, `${coin}.json`), JSON.stringify(body));
  console.log(`${coin}: ${iso(startTs)} .. ${iso(endTs)}  ${closes.length} days, ${filled} gap-filled`);
}
