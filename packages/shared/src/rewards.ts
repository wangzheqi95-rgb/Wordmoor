/**
 * Economy + anti-farming rules. All reward decisions are made on the server
 * with these pure functions; the client only displays the result.
 */
export const ECONOMY = {
  winCoins: 30,
  drawCoins: 15,
  lossCoins: 8,
  perCorrectCoin: 1,
  /** Bot matches pay this fraction. */
  botMultiplier: 0.5,
  /** Max coins earned from battles per UTC day. */
  dailyCap: 400,
  /** Bonus for the first human-opponent win each day. */
  firstWinBonus: 20,
  /** A player must answer (not time out) at least this many rounds to earn anything. */
  minAnsweredRounds: 3,
  /** Same opponent more than this many times in 24h pays reduced coins and no rating. */
  repeatOpponentFreeMatches: 3,
  repeatOpponentMultiplier: 0.2,
  /** If the opponent forfeits before this many rounds, the winner gets the loss payout only. */
  earlyForfeitRounds: 3,
};

export type MatchResult = "win" | "loss" | "draw";

export interface RewardInput {
  result: MatchResult;
  vsBot: boolean;
  correct: number;
  /** Rounds where the player answered (right or wrong). */
  answeredRounds: number;
  roundsPlayed: number;
  opponentForfeited: boolean;
  /** Coins already earned today (UTC). */
  earnedToday: number;
  /** Previous matches vs the same human opponent in the last 24h. */
  recentMatchesVsOpponent: number;
  /** Has the player already had a human win today? */
  hadWinToday: boolean;
}

export interface RewardOutput {
  coins: number;
  capped: boolean;
  /** Should this match change rating? */
  rated: boolean;
  notes: string[];
}

export function computeReward(i: RewardInput): RewardOutput {
  const notes: string[] = [];
  if (i.answeredRounds < ECONOMY.minAnsweredRounds) {
    return { coins: 0, capped: false, rated: !i.vsBot && i.recentMatchesVsOpponent < ECONOMY.repeatOpponentFreeMatches, notes: ["idle"] };
  }
  let base = i.result === "win" ? ECONOMY.winCoins : i.result === "draw" ? ECONOMY.drawCoins : ECONOMY.lossCoins;
  if (i.result === "win" && i.opponentForfeited && i.roundsPlayed < ECONOMY.earlyForfeitRounds) {
    base = ECONOMY.lossCoins;
    notes.push("early-forfeit");
  }
  let coins = base + i.correct * ECONOMY.perCorrectCoin;
  if (!i.vsBot && i.result === "win" && !i.hadWinToday) {
    coins += ECONOMY.firstWinBonus;
    notes.push("first-win");
  }
  let rated = !i.vsBot;
  if (i.vsBot) {
    coins *= ECONOMY.botMultiplier;
    notes.push("bot");
  } else if (i.recentMatchesVsOpponent >= ECONOMY.repeatOpponentFreeMatches) {
    coins *= ECONOMY.repeatOpponentMultiplier;
    rated = false;
    notes.push("repeat-opponent");
  }
  coins = Math.floor(coins);
  const room = Math.max(0, ECONOMY.dailyCap - i.earnedToday);
  const capped = coins > room;
  if (capped) notes.push("daily-cap");
  return { coins: Math.min(coins, room), capped, rated, notes };
}

export function utcDayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}
