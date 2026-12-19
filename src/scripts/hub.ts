import { initCrtToggle } from "./toolbar";

initCrtToggle();

// The calculators used to live at "/". Old share links carry their state in the query,
// so send any link with calculator params to /calculator/ with the query intact.
const CALC_KEYS = ["tab", "cur", "dca_amt", "dca_fee", "dca_mode", "dca_n", "dca_start", "dca_chg", "dca_prices", "dca_final", "be_entry", "be_bfee", "be_sfee", "be_target", "dd_value", "dd_pcts"];
const params = new URLSearchParams(location.search);
if (CALC_KEYS.some((k) => params.has(k))) {
  location.replace("/calculator/" + location.search + location.hash);
}
