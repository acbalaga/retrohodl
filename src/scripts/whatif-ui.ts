import { COIN_LABEL, isCoinId, type CoinId } from "../lib/coins";
import { formatMoney, formatPct, formatSignedMoney, formatSignedPct, formatUnits } from "../lib/format";
import { parseDay, type Series } from "../lib/series";
import { clampBuyDate, computeWhatIf, USD_MAX, USD_MIN, type WhatIfResult } from "../lib/whatif";
import { parseWhatIfQuery, serializeWhatIf, validUsd, type WhatIfState } from "../lib/whatif-state";
import { $, debounce, setFieldError, showState, toneClass } from "./dom";
import { initCrtToggle } from "./toolbar";

initCrtToggle();

const { state, hadInvalid } = parseWhatIfQuery(location.search);
const coinSel = $<HTMLSelectElement>("wi-coin");
const dateIn = $<HTMLInputElement>("wi-date");
const usdIn = $<HTMLInputElement>("wi-usd");
const results = $("wi-results");
const cache = new Map<CoinId, Promise<Series>>();
let runId = 0;

coinSel.value = state.coin;
dateIn.value = state.date;
usdIn.value = state.usd;
$("wi-notice").hidden = !hadInvalid;
$("wi-notice-dismiss").addEventListener("click", () => { $("wi-notice").hidden = true; });

function loadSeries(coin: CoinId): Promise<Series> {
  let p = cache.get(coin);
  if (!p) {
    p = fetch(`/api/prices?coin=${coin}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<Series>;
    });
    p.catch(() => cache.delete(coin));
    cache.set(coin, p);
  }
  return p;
}

const writeUrl = debounce(() => {
  history.replaceState(null, "", location.pathname + serializeWhatIf(state));
}, 150);

const SVG = "http://www.w3.org/2000/svg";
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (text !== undefined) n.textContent = text;
  return n;
}

const compactMoney = (v: number): string =>
  v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `$${Math.round(v / 1e3)}k` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v)}`;

function drawChart(r: WhatIfResult): void {
  const el = $("wi-chart");
  const W = 640, H = 260, L = 52, R = 14, T = 16, B = 28;
  const pts = r.path;
  const lo = Math.min(...pts.map((p) => p.value), r.invested);
  const hi = Math.max(...pts.map((p) => p.value), r.invested);
  const span = hi - lo || 1;
  const x = (i: number) => L + (pts.length === 1 ? 0 : (i / (pts.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / span) * (H - T - B);

  // Thin to ~700 points, always keeping the peak and the last point.
  const step = Math.max(1, Math.floor(pts.length / 700));
  const peakIdx = pts.findIndex((p) => p.date === r.peak.date);
  const keep: number[] = [];
  for (let i = 0; i < pts.length; i += step) keep.push(i);
  if (!keep.includes(peakIdx)) keep.push(peakIdx);
  if (!keep.includes(pts.length - 1)) keep.push(pts.length - 1);
  keep.sort((a, b) => a - b);
  const d = keep.map((i, k) => `${k ? "L" : "M"}${x(i).toFixed(1)} ${y(pts[i].value).toFixed(1)}`).join("");

  const kids: SVGElement[] = [];
  for (const v of [lo, (lo + hi) / 2, hi]) {
    kids.push(svg("line", { class: "chart-grid", x1: L, x2: W - R, y1: y(v), y2: y(v) }));
    kids.push(svg("text", { class: "chart-tick", x: L - 6, y: y(v) + 4, "text-anchor": "end" }, compactMoney(v)));
  }
  kids.push(svg("line", { class: "chart-cost", x1: L, x2: W - R, y1: y(r.invested), y2: y(r.invested) }));
  kids.push(svg("path", { class: "chart-line", d }));
  kids.push(svg("text", { class: "chart-tick", x: L, y: H - 8, "text-anchor": "start" }, r.buyDate));
  kids.push(svg("text", { class: "chart-tick", x: W - R, y: H - 8, "text-anchor": "end" }, r.endDate));
  const px = x(peakIdx), py = y(r.peak.value);
  kids.push(svg("circle", { class: "chart-peak", cx: px, cy: py, r: 5 }));
  const anchor = px > W - 120 ? "end" : px < L + 60 ? "start" : "middle";
  kids.push(svg("text", { class: "chart-peak-label", x: px, y: Math.max(12, py - 10), "text-anchor": anchor }, `Peak ${compactMoney(r.peak.value)}`));
  el.replaceChildren(...kids);
  $("wi-chart-title").textContent =
    `Position value from ${r.buyDate} to ${r.endDate}. Dashed line is the amount invested. Peak ${formatMoney(r.peak.value, "USD")} on ${r.peak.date}.`;
}

function fmtMultiple(x: number): string {
  return `${x.toFixed(x >= 100 ? 0 : 2)}x`;
}

function render(r: WhatIfResult, coin: CoinId, snapNote: string | null): void {
  const tone = toneClass(r.gain);
  const value = $("wi-value");
  value.textContent = formatMoney(r.value, "USD");
  value.className = `headline-value ${tone}`;
  const gain = $("wi-gain");
  gain.textContent = `${formatSignedMoney(r.gain, "USD")} (${formatSignedPct(r.gainPct)}) on ${formatMoney(r.invested, "USD")}`;
  gain.className = `headline-sub ${tone}`;
  $("wi-multiple").textContent = fmtMultiple(r.multiple);
  $("wi-coins").textContent = `${formatUnits(r.coins)} ${COIN_LABEL[coin]}`;
  $("wi-buy").textContent = formatMoney(r.buyPrice, "USD");
  $("wi-now").textContent = formatMoney(r.nowPrice, "USD");
  $("wi-peak").textContent = `${formatMoney(r.peak.value, "USD")} on ${r.peak.date}`;
  const dd = r.drawdown;
  $("wi-dd").textContent = dd.pct === 0 ? "None. Never below a prior high." : `-${formatPct(dd.pct)} over ${dd.days} days (${dd.peakDate} to ${dd.troughDate})`;
  const snap = $("wi-snap");
  snap.hidden = snapNote === null;
  snap.textContent = snapNote ?? "";
  drawChart(r);
  showState(results, "ok");
  $("wi-live").textContent = `${COIN_LABEL[coin]} bought ${r.buyDate}: ${formatMoney(r.value, "USD")} today, ${fmtMultiple(r.multiple)}.`;
}

function empty(msg: string): void {
  $("wi-empty-text").textContent = msg;
  showState(results, "empty");
}
function invalid(msg: string): void {
  $("wi-invalid-text").textContent = msg;
  showState(results, "invalid");
}

async function recompute(): Promise<void> {
  const id = ++runId;
  const coin = state.coin;
  setFieldError("wi-usd", null);
  setFieldError("wi-date", null);

  const usdOk = validUsd(state.usd);
  if (!usdOk) setFieldError("wi-usd", `Enter an amount from ${USD_MIN} to ${USD_MAX.toLocaleString("en-US")}.`);

  let series: Series;
  try {
    series = await loadSeries(coin);
  } catch {
    if (id === runId) invalid("Price data could not be loaded. Try again in a moment.");
    return;
  }
  if (id !== runId) return;

  dateIn.min = series.start;
  dateIn.max = series.asOf;
  $("wi-date-hint").textContent = `${COIN_LABEL[coin]} data runs from ${series.start} to ${series.asOf}.`;
  $("wi-asof").textContent = `Data as of ${series.asOf}.`;

  if (!usdOk) return invalid("Fix the amount to see the result.");
  if (!state.date) return empty("Pick a buy date to see the result.");
  if (parseDay(state.date) === null) {
    setFieldError("wi-date", "Enter a valid date.");
    return invalid("Fix the date to see the result.");
  }

  const clamp = clampBuyDate(series, state.date);
  const snapNote =
    clamp.snapped === "first" ? `${COIN_LABEL[coin]} data starts on ${series.start}. Using that day.`
    : clamp.snapped === "last" ? `The latest close is ${series.asOf}. Using that day.`
    : null;
  const usd = Number(state.usd.replace(/[,\s_']/g, ""));
  render(computeWhatIf(series, { buyDate: clamp.date, usd }), coin, snapNote);
}

coinSel.addEventListener("change", () => {
  if (isCoinId(coinSel.value)) state.coin = coinSel.value;
  writeUrl();
  void recompute();
});
dateIn.addEventListener("change", () => {
  state.date = dateIn.value;
  writeUrl();
  void recompute();
});
const onUsd = debounce(() => void recompute(), 250);
usdIn.addEventListener("input", () => {
  state.usd = usdIn.value.trim();
  writeUrl();
  onUsd();
});
usdIn.addEventListener("blur", () => onUsd.flush());
$("wi-form").addEventListener("submit", (e) => e.preventDefault());

const status = $("wi-status");
const clearStatus = debounce(() => { status.textContent = ""; }, 4000);
$("wi-copy").addEventListener("click", () => {
  writeUrl.flush();
  history.replaceState(null, "", location.pathname + serializeWhatIf(state as WhatIfState));
  const done = (m: string) => { status.textContent = m; clearStatus(); };
  if (!navigator.clipboard) return done("Could not copy. Copy the address from your browser bar instead.");
  navigator.clipboard.writeText(location.href).then(() => done("Link copied."), () => done("Could not copy. Copy the address from your browser bar instead."));
});

void recompute();
