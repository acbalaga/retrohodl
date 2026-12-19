// Daily cron: fetch the last few daily closes per coin from Bitstamp and fold them into KV.
// No API key needed. If this Worker is switched off, the site keeps serving the last good series.
import { foldRecent, type OhlcRow } from "../../../src/lib/recent";

interface KvLike { get(key: string, type: "json"): Promise<unknown>; put(key: string, value: string): Promise<void> }
interface Env { PRICES_KV: KvLike }

const PAIRS: Record<string, string> = {
  btc: "btcusd", eth: "ethusd", sol: "solusd", xrp: "xrpusd", ada: "adausd", doge: "dogeusd", ltc: "ltcusd",
};

async function fetchRows(pair: string): Promise<OhlcRow[]> {
  const res = await fetch(`https://www.bitstamp.net/api/v2/ohlc/${pair}/?step=86400&limit=7`);
  if (!res.ok) throw new Error(`${pair}: HTTP ${res.status}`);
  const body = (await res.json()) as { data?: { ohlc?: OhlcRow[] } };
  return body.data?.ohlc ?? [];
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const now = Date.now();
    const failures: string[] = [];
    for (const [coin, pair] of Object.entries(PAIRS)) {
      try {
        const existing = (await env.PRICES_KV.get(`recent:${coin}`, "json")) as Record<string, number> | null;
        const next = foldRecent(existing, await fetchRows(pair), now);
        await env.PRICES_KV.put(`recent:${coin}`, JSON.stringify(next));
      } catch (e) {
        failures.push(`${coin}: ${(e as Error).message}`);
      }
    }
    if (failures.length) console.error("price-cron failures", failures.join("; "));
  },
};
