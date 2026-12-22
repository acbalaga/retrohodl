import { parseDay } from "./series";

export interface OhlcRow { timestamp: string; close: string }

/**
 * Fold Bitstamp daily candles into the stored map of recent closes.
 * Today's candle is still open, so only days strictly before `nowMs`'s UTC day are kept.
 * Every past close is kept, so the series has no gap however old the backfill gets
 * (about 10 KB per coin per year; a KV value can hold 25 MB). Bad rows are skipped.
 */
export function foldRecent(
  existing: Record<string, number> | null,
  rows: OhlcRow[],
  nowMs: number,
): Record<string, number> {
  const todayStart = Math.floor(nowMs / 86_400_000) * 86_400_000;
  const out: Record<string, number> = { ...(existing ?? {}) };
  for (const r of rows) {
    const ms = Number(r.timestamp) * 1000;
    const close = Number(r.close);
    if (!Number.isFinite(ms) || !(close > 0) || ms >= todayStart) continue;
    const day = new Date(ms).toISOString().slice(0, 10);
    if (parseDay(day) !== null) out[day] = close;
  }
  return out;
}
