/**
 * The ONE fixed 32-colour Wordmoor palette (see docs/ART_SPEC.md).
 * Keys are the single characters used in pixel maps; '.' is transparent.
 */
export const PALETTE: Record<string, string> = {
  "0": "#1a1423", // ink (outlines)
  "1": "#3b2d4a", // night purple
  "2": "#6b5b7b", // dusk mauve
  "3": "#a99bb5", // lilac grey
  "4": "#f2ecf7", // paper white
  "5": "#5c2b29", // dark rust
  "6": "#a3412f", // brick
  "7": "#e0703a", // ember orange
  "8": "#f5b453", // gold
  "9": "#fff1a8", // candle yellow
  a: "#2c4a2e", // pine
  b: "#4f7a3a", // moss
  c: "#8cb33f", // leaf
  d: "#c9e07a", // sprout
  e: "#1f3354", // deep sea
  f: "#2f5d8a", // river blue
  g: "#4f9bd1", // sky
  h: "#a6dcef", // frost
  i: "#3e2a1f", // dark oak
  j: "#6e4a2f", // oak
  k: "#a4714a", // birch
  l: "#d9a878", // sand
  m: "#f3d2b0", // skin light
  n: "#c08a68", // skin mid
  o: "#7a3f63", // plum
  p: "#c25a8a", // berry
  q: "#f29bb8", // blossom
  r: "#4a4a4a", // slate
  s: "#7d7d78", // stone
  t: "#b8b5a8", // pebble
  u: "#3fa39a", // teal
  v: "#9ee6c4", // mint
};

export const PALETTE_KEYS = Object.keys(PALETTE);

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
