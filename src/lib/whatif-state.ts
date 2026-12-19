import { COIN_IDS, isCoinId, type CoinId } from "./coins";
import { parseDay } from "./series";
import { USD_MAX, USD_MIN } from "./whatif";

export interface WhatIfState { coin: CoinId; date: string; usd: string }
export const WHATIF_DEFAULT: WhatIfState = { coin: "btc", date: "", usd: "100" };

/** ?coin=btc&date=2021-11-10&usd=100. Unknown or invalid values fall back to defaults. */
export function parseWhatIfQuery(search: string): { state: WhatIfState; hadInvalid: boolean } {
  const p = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const state: WhatIfState = { ...WHATIF_DEFAULT };
  let hadInvalid = false;
  const coin = p.get("coin")?.toLowerCase();
  if (coin !== undefined) { if (isCoinId(coin)) state.coin = coin; else hadInvalid = true; }
  const date = p.get("date");
  if (date !== null) { if (parseDay(date) !== null) state.date = date; else hadInvalid = true; }
  const usd = p.get("usd");
  if (usd !== null) { if (validUsd(usd)) state.usd = usd; else hadInvalid = true; }
  return { state, hadInvalid };
}

export function validUsd(raw: string): boolean {
  const n = Number(raw.replace(/[,\s_']/g, ""));
  return Number.isFinite(n) && n >= USD_MIN && n <= USD_MAX;
}

export function serializeWhatIf(s: WhatIfState): string {
  const p = new URLSearchParams();
  p.set("coin", s.coin);
  if (s.date) p.set("date", s.date);
  if (s.usd !== WHATIF_DEFAULT.usd) p.set("usd", s.usd);
  return "?" + p.toString();
}
export { COIN_IDS };
