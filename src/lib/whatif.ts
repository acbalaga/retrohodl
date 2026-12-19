import { addDays, daysBetween, parseDay, type Series } from "./series";

export interface WhatIfInput { buyDate: string; usd: number }

export interface WhatIfResult {
  buyDate: string;
  endDate: string;
  coins: number;
  buyPrice: number;
  nowPrice: number;
  invested: number;
  value: number;
  gain: number;
  gainPct: number;
  multiple: number;
  peak: { date: string; value: number };
  /** Largest fall from a running high, measured on position value. */
  drawdown: { pct: number; days: number; peakDate: string; troughDate: string; peakValue: number; troughValue: number };
  /** Position value for each day from buy date to end date. */
  path: { date: string; value: number }[];
}

export const USD_MIN = 1;
export const USD_MAX = 1_000_000;

/** Clamp a requested buy date into [first day of data, last day of data]. */
export function clampBuyDate(series: Series, requested: string): { date: string; snapped: "first" | "last" | null } {
  if (requested < series.start) return { date: series.start, snapped: "first" };
  if (requested > series.asOf) return { date: series.asOf, snapped: "last" };
  return { date: requested, snapped: null };
}

export function computeWhatIf(series: Series, input: WhatIfInput): WhatIfResult {
  if (parseDay(input.buyDate) === null) throw new Error("bad date");
  const i0 = daysBetween(series.start, input.buyDate);
  if (i0 < 0 || i0 >= series.closes.length) throw new Error("date outside series");
  const buyPrice = series.closes[i0];
  const nowPrice = series.closes[series.closes.length - 1];
  const coins = input.usd / buyPrice;

  const path: { date: string; value: number }[] = [];
  let peak = { date: input.buyDate, value: input.usd };
  let runHigh = { date: input.buyDate, value: input.usd };
  let dd = { pct: 0, days: 0, peakDate: input.buyDate, troughDate: input.buyDate, peakValue: input.usd, troughValue: input.usd };

  for (let i = i0; i < series.closes.length; i++) {
    const date = addDays(series.start, i);
    const value = coins * series.closes[i];
    path.push({ date, value });
    if (value > peak.value) peak = { date, value };
    if (value > runHigh.value) runHigh = { date, value };
    const pct = ((runHigh.value - value) / runHigh.value) * 100;
    if (pct > dd.pct) {
      dd = { pct, days: daysBetween(runHigh.date, date), peakDate: runHigh.date, troughDate: date, peakValue: runHigh.value, troughValue: value };
    }
  }

  const value = coins * nowPrice;
  return {
    buyDate: input.buyDate,
    endDate: series.asOf,
    coins,
    buyPrice,
    nowPrice,
    invested: input.usd,
    value,
    gain: value - input.usd,
    gainPct: ((value - input.usd) / input.usd) * 100,
    multiple: value / input.usd,
    peak,
    drawdown: dd,
    path,
  };
}
