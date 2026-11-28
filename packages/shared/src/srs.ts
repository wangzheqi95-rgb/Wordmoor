/**
 * Minimal spaced repetition (Leitner boxes) for the per-user review list.
 * Missed words go to box 0 and are due immediately; each later correct answer
 * moves a word up one box and pushes its due date further out.
 */
export interface ReviewItem {
  entryId: string;
  box: number;
  dueAt: number;
  lapses: number;
  lastSeenAt: number;
}

const HOUR = 3600_000;
export const SRS_INTERVALS_MS = [0, 4 * HOUR, 24 * HOUR, 3 * 24 * HOUR, 7 * 24 * HOUR, 21 * 24 * HOUR];
export const SRS_MAX_BOX = SRS_INTERVALS_MS.length - 1;

export function recordMiss(items: readonly ReviewItem[], entryId: string, now: number): ReviewItem[] {
  const existing = items.find((i) => i.entryId === entryId);
  const updated: ReviewItem = existing
    ? { ...existing, box: 0, dueAt: now, lapses: existing.lapses + 1, lastSeenAt: now }
    : { entryId, box: 0, dueAt: now, lapses: 1, lastSeenAt: now };
  return [...items.filter((i) => i.entryId !== entryId), updated];
}

/** Correct answer on a word that is in the review list. Words past the last box graduate (are removed). */
export function recordCorrect(items: readonly ReviewItem[], entryId: string, now: number): ReviewItem[] {
  const existing = items.find((i) => i.entryId === entryId);
  if (!existing) return items.slice();
  const rest = items.filter((i) => i.entryId !== entryId);
  if (existing.dueAt > now) return [...rest, { ...existing, lastSeenAt: now }]; // not due: no promotion
  const box = existing.box + 1;
  if (box > SRS_MAX_BOX) return rest;
  return [...rest, { ...existing, box, dueAt: now + SRS_INTERVALS_MS[box], lastSeenAt: now }];
}

/** Prompt-selection weights: due words are much more likely to be asked. */
export function reviewWeights(items: readonly ReviewItem[], now: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) m.set(it.entryId, it.dueAt <= now ? 4 + Math.min(it.lapses, 4) : 1.5);
  return m;
}

export function dueCount(items: readonly ReviewItem[], now: number): number {
  return items.filter((i) => i.dueAt <= now).length;
}

/** Share of single-player questions that should come from due review words (2026-11-28: missed words come back). */
export const REVIEW_SHARE = 0.3;

/**
 * Weights that make due review words about `share` of the questions in a pool of `poolSize` candidate words
 * (with a bank of ~3,000 words, a flat boost of 4-8 would almost never ask them). Words not due yet keep a mild
 * boost; with no due words this is the same as reviewWeights.
 */
export function reviewPriorityWeights(items: readonly ReviewItem[], now: number, poolSize: number, share = REVIEW_SHARE): Map<string, number> {
  const m = reviewWeights(items, now);
  const due = items.filter((i) => i.dueAt <= now);
  if (!due.length || poolSize <= due.length) return m;
  // each due word gets weight w so that  due*w / (due*w + others) = share
  const others = poolSize - due.length;
  const w = (share * others) / ((1 - share) * due.length);
  for (const it of due) m.set(it.entryId, Math.max(m.get(it.entryId) ?? 1, w * (1 + Math.min(it.lapses, 4) * 0.1)));
  return m;
}

