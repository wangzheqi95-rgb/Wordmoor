import { PALETTE } from "@lingo/shared";

export { PALETTE, PALETTE_KEYS } from "@lingo/shared";

export function hex(key: string): number {
  return parseInt(PALETTE[key].slice(1), 16);
}

/** Named UI colours, all taken from the palette. */
export const UI = {
  // warm wood + parchment pixel UI (小黑 2026-12-02: "改善一下版面配置跟框"; the reference was for where things go,
  // not for a frosted-glass look)
  bg: 0x22170f,
  panel: 0x4a3123,
  panelLight: 0x6a4630,
  border: 0xc89a5a,
  text: "#fbf0dc",
  textDim: "#cdb796",
  accent: 0xf0a640,
  accentText: "#f5c25e",
  good: hex("c"),
  goodText: "#c9e07a",
  bad: hex("6"),
  badText: "#f08a5c",
  hpHigh: hex("c"),
  hpMid: hex("8"),
  hpLow: hex("6"),
  sky: hex("h"),
  grass: hex("b"),
  dirt: hex("l"),
};
