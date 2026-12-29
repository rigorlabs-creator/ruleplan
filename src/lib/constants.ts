/**
 * Authoritative constants for RulePlan.
 * RP-C1: Exclusively "RulePlan".
 * RP-C2: Verbatim non-engineering & bid-verification disclaimer.
 */
export const VERBATIM_DISCLAIMER =
  "Measurements and material estimates are for planning convenience only. Always verify all dimensions, scale calibrations, and quantities against stamped architectural drawings and field conditions before ordering materials or submitting binding bids. RulePlan does not provide licensed architectural, engineering, or surveying advice.";

export const FREE_MAX_PAGES = 1;
export const FREE_MAX_LAYERS = 3;
export const FREE_MAX_PROJECTS = 1;

export interface TradeColorToken {
  id: string;
  name: string;
  hex: string;
  defaultTrade: string;
}

export const TRADE_COLOR_PALETTE: TradeColorToken[] = [
  { id: "cobalt", name: "Blueprint Cobalt", hex: "#1D4ED8", defaultTrade: "Framing / Walls" },
  { id: "emerald", name: "Drafting Emerald", hex: "#047857", defaultTrade: "Flooring / Tile" },
  { id: "orange", name: "Signal Orange", hex: "#C2410C", defaultTrade: "Electrical / Runs" },
  { id: "crimson", name: "Crimson Deduction", hex: "#BE123C", defaultTrade: "Plumbing / Fire" },
  { id: "violet", name: "Studio Violet", hex: "#6D28D9", defaultTrade: "Drywall / Paint" },
  { id: "teal", name: "Trim Teal", hex: "#0F766E", defaultTrade: "HVAC / Ducting" },
  { id: "ochre", name: "Warm Ochre", hex: "#A16207", defaultTrade: "Roofing / Exterior" },
  { id: "slate", name: "Structural Slate", hex: "#334155", defaultTrade: "Concrete / Site" },
];
