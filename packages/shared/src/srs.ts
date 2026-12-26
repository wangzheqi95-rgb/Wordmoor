/**
 * Spaced repetition for every word a player has learned (spec "Wordmoor 單字出現演算法與複習通知", 小黑 approved
 * 2026-12-26): ts-fsrs 5.4.2 (MIT) estimates, per player and word, how likely the word is still remembered and brings
 * it back when that falls to 90%.
 * - Every learned word gets a card (practice, a first correct answer, a miss); a new card is always due the next day.
 * - Grades: wrong / timeout / "don't know" = Again; correct but slow (> 70% of the time) or with the remove card = Hard;
 *   other correct answers = Good. No Easy (4-option questions can be guessed). Answers under 0.6 s do not count.
 * - Only the first answer to a word each day counts (no grinding the interval up). Online PvP misses are logged only.
 * - At most 50 words are due a day, the most likely forgotten first; the rest wait (no penalty).
 * Old Leitner items and learned words without a card are moved over spread across 14 days (migrateReview).
 */
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card } from "ts-fsrs";

export interface ReviewItem {
  entryId: string;
  /** When the word is due next (ms). */
  dueAt: number;
  lapses: number;
  lastSeenAt: number;
  /** Legacy Leitner box (before FSRS); items with it and no `s` are migrated. */
  box?: number;
  /** FSRS memory state: stability, difficulty, reviews, card state, last review (ms), scheduled days. */
  s?: number;
  d?: number;
  reps?: number;
  st?: number;
  lr?: number;
  sd?: number;
  /** Day number (local) of the last answer that counted: only the first answer of a day counts. */
  day?: number;
  /** Day number (local) on which the card was last reviewed while it was due (counts toward that day's cap). */
  rd?: number;
}

export type Grade = "again" | "hard" | "good";

/** One answer, kept as a record (and sent to the server): word, when, grade ("log" = recorded only), time used. */
export interface ReviewLogEntry {
  id: string;
  t: number;
  g: Grade | "log" | "skip";
  ms: number;
}

const DAY = 86_400_000;
export const SRS = {
  requestRetention: 0.9,
  maximumInterval: 180,
  /** At most this many due words a day (the most likely forgotten first). */
  dailyCap: 50,
  /** Answers faster than this are not counted (spec: 0.6 s). */
  minAnswerMs: 600,
  /** A correct answer using more than this share of the time is Hard. */
  slowShare: 0.7,
  /** Old items and learned words without a card are spread over this many days when moved over. */
  migrateDays: 14,
  /** Answer records kept per language (newest). */
  logCap: 500,
} as const;

const scheduler = fsrs(generatorParameters({
  request_retention: SRS.requestRetention, maximum_interval: SRS.maximumInterval, enable_short_term: false, enable_fuzz: false,
}));

/** Day number of a time; pass the player's UTC offset in minutes (Date#getTimezoneOffset) for local days. */
export function dayNumber(now: number, tzOffsetMin = 0): number {
  return Math.floor((now - tzOffsetMin * 60_000) / DAY);
}

/**
 * The grade of one answer, or null when it does not count (a choice made under 0.6 s, right or wrong; "don't know"
 * and timeouts always count as Again).
 */
export function gradeAnswer(a: { outcome: "correct" | "wrong" | "timeout" | "idk"; elapsedMs: number; limitMs: number; eliminated?: boolean }): Grade | null {
  if (a.outcome === "idk" || a.outcome === "timeout") return "again";
  if (a.elapsedMs < SRS.minAnswerMs) return null;
  if (a.outcome !== "correct") return "again";
  return a.eliminated || a.elapsedMs > a.limitMs * SRS.slowShare ? "hard" : "good";
}

function toCard(it: ReviewItem): Card {
  if (it.s === undefined) return createEmptyCard(new Date(it.lastSeenAt || 0));
  return {
    due: new Date(it.dueAt), stability: it.s, difficulty: it.d ?? 5, elapsed_days: 0, scheduled_days: it.sd ?? 0,
    reps: it.reps ?? 0, lapses: it.lapses, learning_steps: 0, state: (it.st ?? State.Review) as State,
    last_review: it.lr !== undefined ? new Date(it.lr) : undefined,
  } as Card;
}

const RATING: Record<Grade, Rating.Again | Rating.Hard | Rating.Good> = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good };

/** Due on a local day: its due time falls on that day or before (a word learned at 20:00 is due all of the next day). */
export function isDue(it: ReviewItem, now: number, tzOffsetMin = 0): boolean {
  return dayNumber(it.dueAt, tzOffsetMin) <= dayNumber(now, tzOffsetMin);
}

/**
 * Record an answer to a word (creates its card if needed). `day` is today's day number (dayNumber with the player's
 * UTC offset `tzOffsetMin`); a second answer the same day only updates lastSeenAt. A new card is due the next day
 * whatever the grade. A card answered while due is marked with today (rd), so it counts toward today's cap.
 */
export function review(items: readonly ReviewItem[], entryId: string, grade: Grade, now: number, day = dayNumber(now), tzOffsetMin = 0): ReviewItem[] {
  const existing = items.find((i) => i.entryId === entryId);
  const rest = items.filter((i) => i.entryId !== entryId);
  if (existing && existing.s !== undefined && existing.day === day) return [...rest, { ...existing, lastSeenAt: now }];
  const isNew = !existing || existing.s === undefined;
  const wasDue = !!existing && existing.s !== undefined && dayNumber(existing.dueAt, tzOffsetMin) <= day;
  const base: ReviewItem = existing ?? { entryId, dueAt: now, lapses: 0, lastSeenAt: now };
  const next = scheduler.next(toCard(base), new Date(now), RATING[grade]).card;
  const dueAt = isNew ? now + DAY : next.due.getTime();
  return [...rest, {
    entryId, dueAt, lapses: next.lapses, lastSeenAt: now,
    s: next.stability, d: next.difficulty, reps: next.reps, st: next.state, lr: now, sd: Math.round((dueAt - now) / DAY), day,
    ...(wasDue ? { rd: day } : existing?.rd !== undefined ? { rd: existing.rd } : {}),
  }];
}

/** How likely the word is still remembered now (0..1); words without a memory state count as 0. */
export function recallChance(it: ReviewItem, now: number): number {
  if (it.s === undefined) return 0;
  return scheduler.get_retrievability(toCard(it), new Date(now), false) as number;
}

/** Due words already reviewed today (they use up today's cap; works across devices once the cards are synced). */
export function reviewedToday(items: readonly ReviewItem[], now: number, tzOffsetMin = 0): number {
  const day = dayNumber(now, tzOffsetMin);
  return items.filter((i) => i.rd === day).length;
}

/**
 * Today's due words (by local day), most likely forgotten first: at most the daily cap minus the due words already
 * reviewed today, so a day never brings more than 50.
 */
export function dueItems(items: readonly ReviewItem[], now: number, tzOffsetMin = 0, cap: number = SRS.dailyCap): ReviewItem[] {
  const left = Math.max(0, cap - reviewedToday(items, now, tzOffsetMin));
  return items.filter((i) => isDue(i, now, tzOffsetMin))
    .map((i) => ({ i, r: recallChance(i, now) }))
    .sort((a, b) => a.r - b.r || a.i.dueAt - b.i.dueAt)
    .slice(0, left)
    .map((x) => x.i);
}

export function dueCount(items: readonly ReviewItem[], now: number, tzOffsetMin = 0): number {
  const left = Math.max(0, SRS.dailyCap - reviewedToday(items, now, tzOffsetMin));
  return Math.min(left, items.filter((i) => isDue(i, now, tzOffsetMin)).length);
}

/** A stable 0..n-1 spread per word (so a migration gives the same days on every device). */
function spread(id: string, n: number): number {
  let h = 2166136261;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
  return (h >>> 0) % n;
}

/**
 * Move a language's review data over to FSRS: old Leitner items and learned words that have no card become new cards
 * due on days 1..14 (spread by word, never all at once). Items already on FSRS are kept. Returns the same array when
 * there is nothing to do.
 */
export function migrateReview(items: readonly ReviewItem[], learnedIds: readonly string[], now: number): ReviewItem[] {
  const have = new Map(items.map((i) => [i.entryId, i]));
  let changed = false;
  const out: ReviewItem[] = [];
  const add = (id: string, old?: ReviewItem) => {
    changed = true;
    const dueAt = now + (1 + spread(id, SRS.migrateDays)) * DAY;
    out.push({ entryId: id, dueAt, lapses: old?.lapses ?? 0, lastSeenAt: old?.lastSeenAt ?? now, reps: 0 });
  };
  for (const it of items) {
    if (it.s !== undefined) out.push(it);
    else if (it.box !== undefined || it.reps === undefined) {
      // a legacy item: missed words that were due stay due soon (spread over the first days)
      add(it.entryId, it);
    } else out.push(it);
  }
  for (const id of learnedIds) if (!have.has(id)) add(id);
  return changed ? out : (items as ReviewItem[]);
}

/** Keep the newest records (cap). */
export function appendLog(log: readonly ReviewLogEntry[], entries: readonly ReviewLogEntry[], cap: number = SRS.logCap): ReviewLogEntry[] {
  const all = [...log, ...entries];
  return all.length > cap ? all.slice(all.length - cap) : all;
}

/**
 * Merge two copies of a review list (this device and the server): per word the copy answered last wins.
 */
export function mergeReview(a: readonly ReviewItem[], b: readonly ReviewItem[]): ReviewItem[] {
  const m = new Map<string, ReviewItem>();
  for (const it of [...a, ...b]) {
    const cur = m.get(it.entryId);
    if (!cur || (it.lr ?? it.lastSeenAt) > (cur.lr ?? cur.lastSeenAt) || (cur.s === undefined && it.s !== undefined)) m.set(it.entryId, it);
  }
  return [...m.values()];
}

/** Is this a well-formed item (from storage or the network)? */
export function isReviewItem(r: unknown): r is ReviewItem {
  const o = r as ReviewItem;
  return !!o && typeof o === "object" && typeof o.entryId === "string" && o.entryId.length < 120 && Number.isFinite(o.dueAt)
    && Number.isFinite(o.lastSeenAt ?? 0) && (o.s === undefined || Number.isFinite(o.s));
}

/** Prompt-selection weights: due words (within today's cap) are much more likely to be asked. */
export function reviewWeights(items: readonly ReviewItem[], now: number, tzOffsetMin = 0): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of dueItems(items, now, tzOffsetMin)) m.set(it.entryId, 4 + Math.min(it.lapses, 4));
  return m;
}

/** Share of single-player questions that should come from due review words (2026-11-28: missed words come back). */
export const REVIEW_SHARE = 0.3;

/**
 * Weights that make due review words about `share` of the questions in a pool of `poolSize` candidate words.
 * With no due words this is the same as reviewWeights.
 */
export function reviewPriorityWeights(items: readonly ReviewItem[], now: number, poolSize: number, share = REVIEW_SHARE, tzOffsetMin = 0): Map<string, number> {
  const m = reviewWeights(items, now, tzOffsetMin);
  const due = dueItems(items, now, tzOffsetMin);
  if (!due.length || poolSize <= due.length) return m;
  const others = poolSize - due.length;
  const w = (share * others) / ((1 - share) * due.length);
  for (const it of due) m.set(it.entryId, Math.max(m.get(it.entryId) ?? 1, w * (1 + Math.min(it.lapses, 4) * 0.1)));
  return m;
}

/**
 * Old names, kept for callers that only know right/wrong (spelling drill): a miss is Again, a correct answer Good.
 */
export function recordMiss(items: readonly ReviewItem[], entryId: string, now: number, day?: number): ReviewItem[] {
  return review(items, entryId, "again", now, day);
}
export function recordCorrect(items: readonly ReviewItem[], entryId: string, now: number, day?: number): ReviewItem[] {
  return review(items, entryId, "good", now, day);
}
