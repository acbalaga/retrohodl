// GET /api/prices?coin=btc  ->  { coin, start, closes[], asOf }
// Merges the static backfill (/data/prices/<coin>.json) with recent closes from Workers KV
// (written daily by workers/price-cron). If KV is missing or empty, the backfill is served as is.
import { COIN_IDS, isCoinId } from "../../src/lib/coins";
import { mergeSeries } from "../../src/lib/series";

interface KvLike { get(key: string, type: "json"): Promise<unknown> }
interface Env { ASSETS: { fetch(req: Request): Promise<Response> }; PRICES_KV?: KvLike }
interface Ctx { request: Request; env: Env; waitUntil(p: Promise<unknown>): void }
interface EdgeCache { match(r: Request): Promise<Response | undefined>; put(r: Request, res: Response): Promise<void> }

const SIX_HOURS = 6 * 60 * 60;
const json = (body: unknown, status = 200, cache = "no-store"): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });

export const onRequestGet = async ({ request, env, waitUntil }: Ctx): Promise<Response> => {
  const url = new URL(request.url);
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

  const series = mergeSeries(coin, base.start, base.closes, recent);
  const res = json(series, 200, `public, max-age=300, s-maxage=${SIX_HOURS}`);
  if (cache) waitUntil(cache.put(cacheKey, res.clone()));
  return res;
};
