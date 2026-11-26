import { CEFR_LEVELS, type Cefr } from "./types.js";

export function cefrIndex(level: Cefr): number {
  return CEFR_LEVELS.indexOf(level);
}

export function cefrDistance(a: Cefr, b: Cefr): number {
  return Math.abs(cefrIndex(a) - cefrIndex(b));
}

/** Levels within +-radius of `level`, clamped to A1..C2. */
export function cefrNeighbourhood(level: Cefr, radius: number): Cefr[] {
  const i = cefrIndex(level);
  return CEFR_LEVELS.filter((_, j) => Math.abs(i - j) <= radius);
}

/**
 * Suggested CEFR band for a rating. New players (1000) start at A1;
 * every 150 rating points moves one level up. Content above the bank's
 * highest level simply falls back to what exists.
 */
export function cefrForRating(rating: number): Cefr {
  const idx = Math.max(0, Math.min(CEFR_LEVELS.length - 1, Math.floor((rating - 1000) / 150)));
  return CEFR_LEVELS[idx];
}

/** Matchmaking gate: players may meet only at the same or an adjacent CEFR band. */
export function cefrCompatible(a: Cefr, b: Cefr): boolean {
  return cefrDistance(a, b) <= 1;
}

/** Levels questions are drawn from for two matched players: the overlap of their bands. */
export function questionLevels(a: Cefr, b: Cefr): Cefr[] {
  if (a === b) return [a];
  if (!cefrCompatible(a, b)) throw new Error(`Incompatible CEFR bands ${a}/${b}`);
  return cefrIndex(a) < cefrIndex(b) ? [a, b] : [b, a];
}
