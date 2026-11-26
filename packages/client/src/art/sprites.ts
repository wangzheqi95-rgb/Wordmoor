/**
 * Placeholder pixel art, drawn in code from tiny pixel maps using PALETTE.
 * Each map is scaled up by an integer factor so the result matches the size
 * in docs/ART_SPEC.md (battle 64x64, town 32x32, tiles/furniture 16px grid).
 * Real PNGs replace these via public/assets/manifest.json without code changes.
 */
export interface PixelArt {
  rows: string[];
  /** Integer scale applied when generating the texture. */
  scale: number;
  /** Optional palette swaps: from key -> to key. */
  recolor?: Record<string, string>;
}

const hero = [
  "................",
  ".....00000......",
  "....0888880.....",
  "...088888880....",
  "...08mmmmm80....",
  "...0m0mm0mm0....",
  "...0mmmmmmm0....",
  "....0mmnmm0.....",
  "...0ffffff0..t..",
  "..0fff4ffff0.t..",
  "..0mffffffm0.t..",
  "...0ffffff0.000.",
  "...0jj88jj0..j..",
  "...0ff00ff0.....",
  "...0ii00ii0.....",
  "....00..00......",
];

const mossling = [
  "........cc......",
  ".......cdc......",
  "........b.......",
  "......00000.....",
  "....00bbbbb00...",
  "...0bbcbbbbbb0..",
  "..0bbbbbbbbbbb0.",
  "..0bb00bbb00bb0.",
  ".0bbb04bbb04bbb0",
  ".0bbbbbbbbbbbbb0",
  ".0bbbbb000bbbbb0",
  ".0cbbbbbbbbbbbc0",
  ".0abbbbbbbbbbba0",
  "..0aabbbbbbbaa0.",
  "...00000000000..",
  "................",
];

const lanternWisp = [
  ".......00.......",
  "......0ss0......",
  ".....0ssss0.....",
  "....00000000....",
  "....0r9999r0....",
  "...0r989989r0...",
  "...0r897798r0...",
  "...0r877778r0...",
  "...0r897798r0...",
  "...0r989989r0...",
  "....0r9999r0....",
  "....00000000....",
  ".....0ssss0.....",
  "..7...0000...7..",
  "...8........8...",
  "....9......9....",
];

const thornBoar = [
  "................",
  "....6..6..6.....",
  "...656.656.6....",
  "..0555555555....",
  ".055555555550...",
  "05m055555555500.",
  "0555555555555550",
  "0t55555555555550",
  "0tt5555555555550",
  ".0t55555555555.0",
  "..05555555555.0.",
  "...0550000550...",
  "...0ii0..0ii0...",
  "...0ii0..0ii0...",
  "....00....00....",
  "................",
];

const heroTown = [
  ".....00000......",
  "....0888880.....",
  "...08mmmmm80....",
  "...0m0mm0m0.....",
  "....0mmmm0......",
  "...0ffffff0.....",
  "..0mffffffm0....",
  "...0jj88jj0.....",
  "...0ff00ff0.....",
  "....00..00......",
];

export const PIXEL_ART: Record<string, PixelArt> = {
  hero: { rows: hero, scale: 4 },
  rival: { rows: hero, scale: 4, recolor: { f: "o", "8": "i", "4": "q" } },
  mossling: { rows: mossling, scale: 4 },
  lanternWisp: { rows: lanternWisp, scale: 4 },
  thornBoar: { rows: thornBoar, scale: 4 },
  hero_town: { rows: heroTown, scale: 2 },
};

/** Monster roster for AI battles (sprite key + i18n name key). */
export const MONSTERS = [
  { sprite: "mossling", nameKey: "monster.mossling" },
  { sprite: "lanternWisp", nameKey: "monster.lanternWisp" },
  { sprite: "thornBoar", nameKey: "monster.thornBoar" },
] as const;
