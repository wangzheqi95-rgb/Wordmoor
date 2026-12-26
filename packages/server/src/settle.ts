import {
  assessBattle, computeReward, ELO, kFactor, needsReview, levelForXp, updateRating, xpForMatch,
  type BattleEndMsg, type BattleSummary, type LearningLang, type Side,
} from "@lingo/shared";
import { randomUUID } from "node:crypto";
import { ratingOf, rollDaily } from "./auth.js";
import { withUserLock } from "./locks.js";
import { countGoal } from "./goals.js";
import type { Repository, UserRecord } from "./repo/types.js";

const DAY = 24 * 3600_000;

/** Words of the last 5 ranked matches (10 rounds each) are kept per player (design doc v3.6). */
export const RECENT_PROMPTS_KEPT = 50;

export interface SettleInput {
  learning: LearningLang;
  /** userId per side, or null for the bot. */
  userIds: [string | null, string | null];
  botRating: number | null;
  summary: BattleSummary;
  /** Effective times of every answer per side (anti-cheat heuristics). */
  answerTimes: [number[], number[]];
  /** Friendly (invited) match: XP only. */
  friendly?: boolean;
  now?: number;
}

/**
 * Authoritative end-of-battle bookkeeping: rewards (with anti-farming), ELO,
 * XP, daily counters, match history. Returns the battleEnd message per side.
 */
export function settleBattle(repo: Repository, inp: SettleInput): Promise<[BattleEndMsg | null, BattleEndMsg | null]> {
  return withUserLock(inp.userIds.filter((x): x is string => !!x), () => settleLocked(repo, inp));
}

async function settleLocked(repo: Repository, inp: SettleInput): Promise<[BattleEndMsg | null, BattleEndMsg | null]> {
  const now = inp.now ?? Date.now();
  const { summary, learning } = inp;
  const users = await Promise.all(inp.userIds.map((id) => (id ? repo.getUser(id) : Promise.resolve(null)))) as [UserRecord | null, UserRecord | null];
  for (const u of users) if (u) rollDaily(u, now);
  const oldRatings = [0, 1].map((i) => (users[i] ? ratingOf(users[i]!, learning) : inp.botRating ?? ELO.initial));
  const bothHuman = !!(users[0] && users[1]);
  const recent = bothHuman ? await repo.countMatchesBetween(users[0]!.id, users[1]!.id, now - DAY) : 0;
  const out: [BattleEndMsg | null, BattleEndMsg | null] = [null, null];
  const coins: [number, number] = [0, 0];
  const ratingAfter: [number | null, number | null] = [null, null];
  const winner = summary.state.winner ?? "draw";

  for (const side of [0, 1] as Side[]) {
    const u = users[side];
    if (!u) continue;
    rollDaily(u, now);
    const other = (1 - side) as Side;
    const vsBot = !users[other];
    const result = winner === "draw" ? "draw" : winner === side ? "win" : "loss";
    const s = summary.sides[side];
    const computed = computeReward({
      result, vsBot, correct: s.correct, answeredRounds: s.answeredRounds, roundsPlayed: summary.state.round,
      opponentForfeited: summary.reason === "forfeit" && result === "win",
      earnedToday: u.daily.earned, earnedTodayFromBots: u.daily.earnedFromBots,
      recentMatchesVsOpponent: recent, hadWinToday: u.daily.hadHumanWin,
    });
    const reward = inp.friendly ? { ...computed, coins: 0, capped: false, rated: false } : computed;
    const k = vsBot ? kFactor(0, true) : reward.rated ? kFactor(u.ratedGames[learning] ?? 0, false) : 0;
    const score = result === "win" ? 1 : result === "draw" ? 0.5 : 0;
    const before = oldRatings[side];
    const after = k > 0 ? updateRating(before, oldRatings[other], score, k) : before;
    const xp = xpForMatch(result, vsBot, s.answeredRounds);

    u.ratings[learning] = after;
    if (!vsBot && reward.rated) {
      u.ratedGames[learning] = (u.ratedGames[learning] ?? 0) + 1;
      u.seasonGames = { ...u.seasonGames, [learning]: (u.seasonGames?.[learning] ?? 0) + 1 };
    }
    u.gamesPlayed += 1;
    u.coins += reward.coins;
    u.xp += xp;
    u.daily.earned += reward.coins;
    if (vsBot) u.daily.earnedFromBots += reward.coins;
    if (!vsBot && result === "win" && reward.coins > 0) u.daily.hadHumanWin = true;
    const verdict = assessBattle(inp.answerTimes[side], s.correct);
    u.flags.fastAnswers += verdict.fastAnswers;
    if (verdict.suspicious) u.flags.suspiciousBattles = (u.flags.suspiciousBattles ?? 0) + 1;
    u.flags.underReview = needsReview(u.flags);
    u.lastSeenAt = now;
    // remember this match's words (5 matches x 10 rounds) so they are not asked again soon
    if (!inp.friendly) u.recentPrompts = [...summary.promptIds, ...(u.recentPrompts ?? [])].slice(0, RECENT_PROMPTS_KEPT);
    // daily goals: a battle counts once the player really answered (same 3-answer rule as coins);
    // "correct" counts answers slower than the instant-guess cut-off (correctIds)
    if (s.answeredRounds >= 3) countGoal(u, "battle", 1, now);
    countGoal(u, "correct", s.correctIds.length, now);
    await repo.saveUser(u);

    coins[side] = reward.coins;
    ratingAfter[side] = after;
    out[side] = {
      result, reason: summary.reason, missed: s.missed, correctIds: s.correctIds, answers: s.answers, practice: false,
      rating: { before, after }, coins: { earned: reward.coins, total: u.coins, capped: reward.capped }, xp, stats: s.stats,
    };
  }

  await repo.addMatch({
    id: randomUUID(), at: now, learning, players: inp.userIds,
    winner, reason: summary.reason, rounds: summary.state.round, ratingAfter, coins,
  });
  return out;
}

export function accountLevel(u: UserRecord): number {
  return levelForXp(u.xp);
}
