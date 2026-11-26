import { PALETTE } from "@lingo/shared";

export { PALETTE, PALETTE_KEYS } from "@lingo/shared";

export function hex(key: string): number {
  return parseInt(PALETTE[key].slice(1), 16);
}

/** Named UI colours, all taken from the palette. */
export const UI = {
  bg: hex("0"),
  panel: hex("1"),
  panelLight: hex("2"),
  border: hex("3"),
  text: "#f2ecf7",
  textDim: "#a99bb5",
  accent: hex("8"),
  accentText: "#f5b453",
  good: hex("c"),
  goodText: "#c9e07a",
  bad: hex("6"),
  badText: "#e0703a",
  hpHigh: hex("c"),
  hpMid: hex("8"),
  hpLow: hex("6"),
  sky: hex("h"),
  grass: hex("b"),
  dirt: hex("l"),
};
