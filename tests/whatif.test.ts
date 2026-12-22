import { describe, expect, it } from "vitest";
import { computeWhatIf, clampBuyDate } from "../src/lib/whatif";
import { mergeSeries, addDays, daysBetween } from "../src/lib/series";
import { parseWhatIfQuery, serializeWhatIf } from "../src/lib/whatif-state";
import btc from "../public/data/prices/btc.json";
import eth from "../public/data/prices/eth.json";
import sol from "../public/data/prices/sol.json";
import xrp from "../public/data/prices/xrp.json";
import ada from "../public/data/prices/ada.json";
import doge from "../public/data/prices/doge.json";
import ltc from "../public/data/prices/ltc.json";

const mk = (closes: number[]) => mergeSeries("t", "2020-01-01", closes, {});

describe("computeWhatIf", () => {
  it("doubles then halves: value, multiple, peak and drawdown", () => {
    const s = mk([10, 20, 5, 15]);
    const r = computeWhatIf(s, { buyDate: "2020-01-01", usd: 100 });
    expect(r.coins).toBe(10);
    expect(r.value).toBe(150);
    expect(r.multiple).toBe(1.5);
    expect(r.gain).toBe(50);
    expect(r.gainPct).toBe(50);
    expect(r.peak).toEqual({ date: "2020-01-02", value: 200 });
    expect(r.drawdown.pct).toBe(75);
    expect(r.drawdown.days).toBe(1);
    expect(r.drawdown.peakDate).toBe("2020-01-02");
    expect(r.drawdown.troughDate).toBe("2020-01-03");
    expect(r.path).toHaveLength(4);
  });
  it("counts a fall below the buy price as drawdown from the buy day", () => {
    const r = computeWhatIf(mk([10, 8, 6, 9]), { buyDate: "2020-01-01", usd: 100 });
    expect(r.peak.value).toBe(100);
    expect(r.drawdown.pct).toBeCloseTo(40);
    expect(r.drawdown.days).toBe(2);
    expect(r.multiple).toBeCloseTo(0.9);
  });
  it("starts the path at the chosen buy date", () => {
    const r = computeWhatIf(mk([10, 20, 5, 15]), { buyDate: "2020-01-03", usd: 50 });
    expect(r.coins).toBe(10);
    expect(r.path[0].date).toBe("2020-01-03");
    expect(r.drawdown.pct).toBe(0);
    expect(r.multiple).toBe(3);
  });
  it("buying on the last day gives 1x", () => {
    const r = computeWhatIf(mk([10, 20]), { buyDate: "2020-01-02", usd: 10 });
    expect(r.multiple).toBe(1);
  });
});

describe("clampBuyDate", () => {
  const s = mk([1, 2, 3]);
  it("snaps early and late dates", () => {
    expect(clampBuyDate(s, "2019-05-05")).toEqual({ date: "2020-01-01", snapped: "first" });
    expect(clampBuyDate(s, "2021-05-05")).toEqual({ date: "2020-01-03", snapped: "last" });
    expect(clampBuyDate(s, "2020-01-02")).toEqual({ date: "2020-01-02", snapped: null });
  });
});

describe("mergeSeries", () => {
  it("appends newer days, carries over gaps, never overwrites backfill", () => {
    const s = mergeSeries("t", "2020-01-01", [1, 2, 3], { "2020-01-03": 99, "2020-01-04": 4, "2020-01-06": 6 });
    expect(s.closes).toEqual([1, 2, 3, 4, 4, 6]);
    expect(s.asOf).toBe("2020-01-06");
  });
  it("ignores garbage keys and non-positive values", () => {
    const s = mergeSeries("t", "2020-01-01", [1, 2], { x: 5, "2020-01-03": -1 });
    expect(s.closes).toEqual([1, 2]);
  });
});

describe("dates and url state", () => {
  it("date helpers", () => {
    expect(addDays("2020-02-28", 2)).toBe("2020-03-01");
    expect(daysBetween("2020-01-01", "2021-01-01")).toBe(366);
  });
  it("round-trips a share link", () => {
    const { state, hadInvalid } = parseWhatIfQuery("?coin=eth&date=2021-11-10&usd=2500");
    expect(hadInvalid).toBe(false);
    expect(state).toEqual({ coin: "eth", date: "2021-11-10", usd: "2500" });
    expect(parseWhatIfQuery(serializeWhatIf(state)).state).toEqual(state);
  });
  it("rejects bad values", () => {
    const r = parseWhatIfQuery("?coin=bnb&date=2021-13-40&usd=0");
    expect(r.hadInvalid).toBe(true);
    expect(r.state.coin).toBe("btc");
    expect(r.state.date).toBe("");
    expect(r.state.usd).toBe("100");
  });
});

describe("backfill files", () => {
  it("are well formed and positive", () => {
    for (const j of [btc, eth, sol, xrp, ada, doge, ltc]) {
      expect(j.coin).toMatch(/^[a-z]+$/);
      expect(j.closes.length).toBeGreaterThan(300);
      expect(j.closes.every((x: number) => x > 0)).toBe(true);
    }
  });
  it("BTC known closes", () => {
    const j = btc;
    const at = (d: string) => j.closes[daysBetween(j.start, d)];
    expect(at("2021-11-10")).toBeGreaterThan(64000);
    expect(at("2021-11-10")).toBeLessThan(66000);
    expect(at("2022-11-21")).toBeGreaterThan(15000);
    expect(at("2022-11-21")).toBeLessThan(17000);
  });
});

import { foldRecent } from "../src/lib/recent";
describe("foldRecent", () => {
  const now = Date.parse("2026-12-20T01:20:00Z");
  const d = (s: string) => String(Date.parse(s + "T00:00:00Z") / 1000);
  it("drops today's open candle and bad rows, keeps closed days", () => {
    const out = foldRecent({ "2026-12-17": 1 }, [
      { timestamp: d("2026-12-18"), close: "2" },
      { timestamp: d("2026-12-19"), close: "3" },
      { timestamp: d("2026-12-20"), close: "4" },
      { timestamp: d("2026-12-16"), close: "nope" },
    ], now);
    expect(out).toEqual({ "2026-12-17": 1, "2026-12-18": 2, "2026-12-19": 3 });
  });
  it("keeps every close over many daily runs, so an old backfill leaves no gap", () => {
    const start = Date.parse("2026-01-01T00:00:00Z") / 1000;
    const candle = (day: number) => ({ timestamp: String(start + day * 86400), close: String(100 + day) });
    let stored: Record<string, number> | null = null;
    // backfill covers day 0 only; the cron then runs daily for 400 days, seeing the last 7 candles
    for (let today = 1; today <= 400; today++) {
      const rows = Array.from({ length: 7 }, (_, i) => candle(today - i)).filter((r) => Number(r.timestamp) >= start);
      stored = foldRecent(stored, rows, (start + today * 86400 + 4800) * 1000);
    }
    const s = mergeSeries("btc", "2026-01-01", [100], stored!);
    expect(s.closes).toEqual(Array.from({ length: 400 }, (_, i) => 100 + i));
  });
});
