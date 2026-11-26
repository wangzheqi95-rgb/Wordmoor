/**
 * Anti-cheat heuristics (server-side). Reading a word and choosing among four
 * translations takes humans well over a second on average; scripted clients
 * are both fast AND accurate. Flags never punish automatically: they put the
 * account "under review", which hides it from leaderboards until a moderator
 * clears it.
 */
export const ANTI_CHEAT = {
  /** A single answer faster than this (after latency allowance) is counted as inhuman. */
  fastAnswerMs: 350,
  /** Battles with >= minCorrect correct answers and a median answer time below this are suspicious. */
  suspiciousMedianMs: 900,
  minCorrectForPattern: 8,
  /** Lifetime thresholds that put an account under review. */
  reviewFastAnswers: 15,
  reviewSuspiciousBattles: 3,
};

export interface BattleAssessment {
  fastAnswers: number;
  suspicious: boolean;
  medianMs: number | null;
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** `answerTimes`: effective times of every answer the player gave in one battle. */
export function assessBattle(answerTimes: readonly number[], correct: number): BattleAssessment {
  const fastAnswers = answerTimes.filter((t) => t < ANTI_CHEAT.fastAnswerMs).length;
  const med = median(answerTimes);
  const suspicious = correct >= ANTI_CHEAT.minCorrectForPattern && med !== null && med < ANTI_CHEAT.suspiciousMedianMs;
  return { fastAnswers, suspicious, medianMs: med };
}

export interface CheatFlags {
  fastAnswers: number;
  suspiciousBattles?: number;
  reviewed: boolean;
}

/** Under review = crossed a threshold and not yet cleared by a moderator. */
export function needsReview(f: CheatFlags): boolean {
  if (f.reviewed) return false;
  return f.fastAnswers >= ANTI_CHEAT.reviewFastAnswers || (f.suspiciousBattles ?? 0) >= ANTI_CHEAT.reviewSuspiciousBattles;
}
