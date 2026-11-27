/**
 * Tile spelling (design doc §4.7): build the word from shuffled letter / kana tiles. Untimed, used in adventure
 * and review only (never in ranked). Mandarin uses pinyin-tone questions instead, so it gets no puzzle here.
 */
import { shuffle, type Rng } from "./rng.js";
import type { WordEntry } from "./types.js";

export interface SpellPuzzle {
  entryId: string;
  /** The answer, tile by tile. */
  answer: string[];
  /** Tiles in display order: the answer's tiles plus decoys, shuffled. */
  tiles: string[];
}

const SMALL_KANA = /^[ぁぃぅぇぉゃゅょゎっァィゥェォャュョヮッー]$/;
const EN_DECOYS = "etaoinshrdlucmfwypvbgk";
const ES_DECOYS = "eaosrnidlctumpbgvyqhfzjñx";
const KANA_DECOYS = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわん";

/** Split the spelling into tiles: letters for en/es, kana for ja (small kana and ー stay with the one before). */
export function spellTiles(e: WordEntry): string[] | null {
  if (e.lang === "zh") return null;
  if (e.lang === "ja") {
    const kana = e.reading || e.lemma;
    if (!/^[぀-ヿー]+$/.test(kana)) return null;
    const out: string[] = [];
    for (const ch of kana) {
      if (SMALL_KANA.test(ch) && out.length) out[out.length - 1] += ch;
      else out.push(ch);
    }
    return out;
  }
  const w = e.lemma.toLowerCase();
  if (!/^\p{L}+$/u.test(w)) return null; // phrases, hyphens and apostrophes: not a tile puzzle
  return [...w];
}

/**
 * A puzzle for `e`, or null when the word cannot be spelled with tiles (Mandarin, phrases, 2 tiles or fewer,
 * more than 10 tiles). `decoys` extra tiles that are not in the word make it harder (A2+: 2).
 */
export function buildSpellPuzzle(e: WordEntry, rng: Rng, decoys = 0): SpellPuzzle | null {
  const answer = spellTiles(e);
  if (!answer || answer.length < 3 || answer.length > 10) return null;
  const pool = [...(e.lang === "ja" ? KANA_DECOYS : e.lang === "es" ? ES_DECOYS : EN_DECOYS)].filter((c) => !answer.includes(c));
  const extra = shuffle(rng, pool).slice(0, decoys);
  let tiles = shuffle(rng, [...answer, ...extra]);
  // never hand out the tiles already in the right order
  for (let i = 0; i < 5 && tiles.slice(0, answer.length).join("") === answer.join(""); i++) tiles = shuffle(rng, tiles);
  return { entryId: e.id, answer, tiles };
}

/** True when the picked tiles (indices into `tiles`, each used once) spell the word. Same-looking tiles are interchangeable. */
export function checkSpell(p: SpellPuzzle, picked: readonly number[]): boolean {
  if (picked.length !== p.answer.length || new Set(picked).size !== picked.length) return false;
  return picked.every((i, k) => i >= 0 && i < p.tiles.length && p.tiles[i] === p.answer[k]);
}
