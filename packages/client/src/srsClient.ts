/**
 * Client side of spaced repetition (shared/srs.ts, spec 12/26): grading battle and practice answers into the review
 * list on this device, the answer log, and keeping both in step with the server.
 */
import {
  appendLog, dayNumber, dueCount, dueItems, gradeAnswer, mergeReview, review, type AnswerRecord, type Grade, type LearningLang,
  type ReviewItem, type ReviewLogEntry,
} from "@lingo/shared";
import { reviewApi } from "./net/api";
import { recordLearned, reviewList, save, state } from "./state";

/** Today's local day number (the "first answer of the day" rule and the reminder use local days). */
export const today = (now = Date.now()): number => dayNumber(now, tz(now));
/** The player's UTC offset in minutes (Date#getTimezoneOffset): due dates and the daily cap go by local days. */
export const tz = (now = Date.now()): number => new Date(now).getTimezoneOffset();

function log(lang: LearningLang, entries: ReviewLogEntry[]): void {
  if (!entries.length) return;
  state.reviewLog ??= {};
  state.reviewLog[lang] = appendLog(state.reviewLog[lang] ?? [], entries);
  state.reviewSync ??= {};
  const sync = (state.reviewSync[lang] ??= { since: 0, unsentLog: 0 });
  sync.unsentLog = Math.min(state.reviewLog[lang]!.length, sync.unsentLog + entries.length);
}

/**
 * Grade a battle's answers. Online PvP: a miss is only logged (spec: it does not change the schedule).
 * Returns how many of the answers were words that were due (daily goal "review N words").
 */
export function gradeBattle(lang: LearningLang, answers: readonly AnswerRecord[], online: boolean, now = Date.now()): number {
  const day = today(now);
  let items = reviewList(lang);
  const due = new Set(dueItems(items, now, tz(now)).map((i) => i.entryId));
  const entries: ReviewLogEntry[] = [];
  let reviewed = 0;
  for (const a of answers) {
    const g = gradeAnswer(a);
    const logOnly = online && a.outcome !== "correct";
    entries.push({ id: a.entryId, t: now, g: g === null ? "skip" : logOnly ? "log" : g, ms: a.elapsedMs });
    if (g === null || logOnly) continue;
    if (due.has(a.entryId) && a.outcome === "correct") reviewed++;
    items = review(items, a.entryId, g, now, day, tz(now));
  }
  state.review[lang] = items;
  recordLearned(lang, answers.filter((a) => a.outcome === "correct" && a.elapsedMs >= 600).map((a) => a.entryId));
  log(lang, entries);
  save();
  return reviewed;
}

/** One practice / drill answer (untimed: right = Good, wrong = Again). */
export function gradeOne(lang: LearningLang, entryId: string, grade: Grade, now = Date.now()): void {
  state.review[lang] = review(reviewList(lang), entryId, grade, now, today(now), tz(now));
  log(lang, [{ id: entryId, t: now, g: grade, ms: 0 }]);
  save();
}

export const dueNow = (lang: LearningLang): number => dueCount(reviewList(lang), Date.now(), tz());

/** Due words for a review drill, most likely forgotten first. */
export const dueWords = (lang: LearningLang, n: number): ReviewItem[] => dueItems(reviewList(lang), Date.now(), tz()).slice(0, n);

let syncing = false;
/**
 * Send what changed since the last sync (in small parts: the server takes small bodies) and take what changed on the
 * server (other devices). Quietly does nothing offline.
 */
export async function syncReview(lang: LearningLang): Promise<void> {
  if (!state.account || syncing) return;
  syncing = true;
  try {
    state.reviewSync ??= {};
    const sync = (state.reviewSync[lang] ??= { since: 0, unsentLog: 0 });
    // what changed on this device since the last push (this device's clock), everything the first time
    const pushedAt = sync.pushedAt ?? 0, startedAt = Date.now();
    const changed = reviewList(lang).filter((i) => pushedAt === 0 || i.lastSeenAt >= pushedAt);
    const logAll = state.reviewLog?.[lang] ?? [];
    const unsent = logAll.slice(logAll.length - sync.unsentLog);
    const PART = 40; // the server takes bodies up to 16 KB
    let serverItems: ReviewItem[] = [];
    let serverTime = sync.since;
    const parts = Math.max(1, Math.ceil(changed.length / PART), Math.ceil(unsent.length / PART));
    for (let k = 0; k < parts; k++) {
      const r = await reviewApi.sync(lang, k === 0 ? sync.since : Number.MAX_SAFE_INTEGER, changed.slice(k * PART, (k + 1) * PART), unsent.slice(k * PART, (k + 1) * PART));
      if (r.error || !Array.isArray(r.items)) return;
      if (k === 0) { serverItems = r.items; serverTime = r.now ?? serverTime; }
    }
    state.review[lang] = mergeReview(reviewList(lang), serverItems);
    sync.since = serverTime;
    sync.pushedAt = startedAt;
    sync.unsentLog = 0;
    save();
  } finally {
    syncing = false;
  }
}
