/** A daily close series: closes[i] is the close of day (start + i), UTC. */
export interface Series {
  coin: string;
  start: string; // YYYY-MM-DD
  closes: number[];
  /** date of the last close, YYYY-MM-DD */
  asOf: string;
}

const DAY_MS = 86_400_000;

export function parseDay(s: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(s + "T00:00:00Z");
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10) === s ? t : null;
}

export function formatDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  return formatDay((parseDay(day) as number) + n * DAY_MS);
}

export function daysBetween(a: string, b: string): number {
  return Math.round(((parseDay(b) as number) - (parseDay(a) as number)) / DAY_MS);
}

/** asOf for a series of known length. */
export function seriesEnd(start: string, length: number): string {
  return addDays(start, length - 1);
}

/**
 * Merge the static backfill with recent closes (date -> close) from the cron feed.
 * Days after the backfill end come from `recent`; a missing day repeats the previous close.
 * Recent values never overwrite backfill days. Returns the backfill unchanged if nothing is newer.
 */
export function mergeSeries(
  coin: string,
  start: string,
  backfill: number[],
  recent: Record<string, number>,
): Series {
  const closes = backfill.slice();
  const backfillEnd = seriesEnd(start, backfill.length);
  const newer = Object.keys(recent)
    .filter((d) => parseDay(d) !== null && d > backfillEnd && recent[d] > 0)
    .sort();
  if (newer.length) {
    const last = newer[newer.length - 1];
    let prev = closes[closes.length - 1];
    for (let d = addDays(backfillEnd, 1); d <= last; d = addDays(d, 1)) {
      if (recent[d] > 0) prev = recent[d];
      closes.push(prev);
    }
  }
  return { coin, start, closes, asOf: seriesEnd(start, closes.length) };
}
