// One Worker for the whole site.
//  - fetch: GET /api/prices?coin=btc -> { coin, start, closes[], asOf }. Everything else is static assets
//    (served directly by the assets layer; run_worker_first only routes /api/* here).
//  - scheduled: daily cron folds the last 90 days of Bitstamp closes into KV and keeps them all. No API key.
// If the cron stops, the last good series keeps serving and the page shows "Data as of".
import { COIN_IDS, isCoinId } from "../src/lib/coins";
import { foldRecent, type OhlcRow } from "../src/lib/recent";
import { mergeSeries } from "../src/lib/series";

interface KvLike { get(key: string, type: "json"): Promise<unknown>; put(key: string, value: string): Promise<void> }
interface Env { ASSETS: { fetch(req: Request): Promise<Response> }; PRICES_KV?: KvLike }
interface EdgeCache { match(r: Request): Promise<Response | undefined>; put(r: Request, res: Response): Promise<void> }
interface ExecCtx { waitUntil(p: Promise<unknown>): void }

const SIX_HOURS = 6 * 60 * 60;
const PAIRS: Record<string, string> = {
  btc: "btcusd", eth: "ethusd", sol: "solusd", xrp: "xrpusd", ada: "adausd", doge: "dogeusd", ltc: "ltcusd",
};

const json = (body: unknown, status = 200, cache = "no-store"): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });

async function prices(url: URL, env: Env, ctx: ExecCtx): Promise<Response> {
  const coin = (url.searchParams.get("coin") ?? "").toLowerCase();
  if (!isCoinId(coin)) return json({ error: "unknown coin", coins: COIN_IDS }, 400);

  const cache = (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default;
  const cacheKey = new Request(`${url.origin}/api/prices?coin=${coin}`);
  const hit = await cache?.match(cacheKey);
  if (hit) return hit;

  const asset = await env.ASSETS.fetch(new Request(new URL(`/data/prices/${coin}.json`, url.origin)));
  if (!asset.ok) return json({ error: "no data" }, 502);
  const base = (await asset.json()) as { start: string; closes: number[] };

  let recent: Record<string, number> = {};
  try {
    const kv = await env.PRICES_KV?.get(`recent:${coin}`, "json");
    if (kv && typeof kv === "object") recent = kv as Record<string, number>;
  } catch {
    // KV unavailable: serve the backfill alone
  }

  const res = json(mergeSeries(coin, base.start, base.closes, recent), 200, `public, max-age=300, s-maxage=${SIX_HOURS}`);
  if (cache) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

// 90 days per run, so the cron can be down for up to about three months without losing a close.
async function fetchRows(pair: string): Promise<OhlcRow[]> {
  const res = await fetch(`https://www.bitstamp.net/api/v2/ohlc/${pair}/?step=86400&limit=90`);
  if (!res.ok) throw new Error(`${pair}: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: { ohlc?: OhlcRow[] } };
  return body.data?.ohlc ?? [];
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecCtx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/prices" && request.method === "GET") return prices(url, env, ctx);
    if (url.pathname.startsWith("/api/")) return json({ error: "not found" }, 404);
    return env.ASSETS.fetch(request);
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.PRICES_KV) throw new Error("PRICES_KV binding missing");
    const now = Date.now();
    const failures: string[] = [];
    for (const [coin, pair] of Object.entries(PAIRS)) {
      try {
        const existing = (await env.PRICES_KV.get(`recent:${coin}`, "json")) as Record<string, number> | null;
        await env.PRICES_KV.put(`recent:${coin}`, JSON.stringify(foldRecent(existing, await fetchRows(pair), now)));
      } catch (e) {
        failures.push(`${coin}: ${(e as Error).message}`);
      }
    }
    if (failures.length) console.error("price cron failures", failures.join("; "));
  },
};
