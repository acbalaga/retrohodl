export const COIN_IDS = ["btc", "eth", "sol", "xrp", "ada", "doge", "ltc"] as const;
export type CoinId = (typeof COIN_IDS)[number];
export const COIN_LABEL: Record<CoinId, string> = {
  btc: "BTC", eth: "ETH", sol: "SOL", xrp: "XRP", ada: "ADA", doge: "DOGE", ltc: "LTC",
};
export const isCoinId = (v: string): v is CoinId => (COIN_IDS as readonly string[]).includes(v);
