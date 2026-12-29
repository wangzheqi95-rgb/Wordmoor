import type { BossInfo } from "./boss.js";
import type { DailyGoalsState } from "./daily.js";
import type { RoundResult } from "./battle.js";
import type { PlayerQuestion } from "./quiz.js";
import type { Cefr, LearningLang, NativeLang } from "./types.js";
import type { HouseState } from "./housing.js";

/** Messages shared by the offline engine and the network protocol. */
export interface PlayerCard {
  name: string;
  rating: number;
  isBot: boolean;
  /** Sprite key for bots (monster) / heroes. */
  sprite: string;
}

export interface MatchStartMsg {
  you: PlayerCard;
  opponent: PlayerCard;
  rounds: number;
  maxHp: number;
  /** The opponent's starting HP when it differs (bosses). */
  opponentMaxHp?: number;
  roundTimeMs: number;
  learning: LearningLang;
  /** Present when re-sent after a reconnect. */
  resume?: { round: number; hp: { you: number; opponent: number } };
}

export interface RoundStartMsg {
  round: number; // 1-based
  totalRounds: number;
  question: PlayerQuestion;
  timeLimitMs: number;
  /** Boss battles: current phase and shield. */
  boss?: BossInfo;
}

export interface RoundResultMsg {
  round: number;
  correctIndex: number;
  yourChoice: number | null;
  you: RoundResult;
  opponent: RoundResult;
  hp: { you: number; opponent: number };
  /** Boss battles: phase / shield after this round, and what just happened. */
  boss?: BossInfo;
  /**
   * Adventure rules (pve.ts): the monster attacks now. Its damage lands after the dodge window (QTE) closes, in a
   * counterResult message; `hp.you` here is still before the attack.
   */
  counter?: { damage: number; windowMs: number };
}

/** Adventure rules: how the monster's attack went (sent after the dodge window). */
export interface CounterResultMsg {
  round: number;
  outcome: "dodged" | "hit" | "off";
  damage: number;
  hp: { you: number; opponent: number };
}

export interface MissedWord {
  entryId: string;
  lemma: string;
  reading?: string;
  meaning: string;
}

/** Match stats for the end screen. */
export interface BattleStats {
  rounds: number;
  correct: number;
  /** Rounds that ran out of time (adventure stars). */
  timeouts?: number;
  /** Average time of correct answers (ms), or null if none. */
  avgCorrectMs: number | null;
  fastestMs: number | null;
  fastestLemma: string | null;
  /** Adventure rules: stars earned (HP left and speed), and the hero's HP at the end. */
  stars?: number;
  heroHpLeft?: number;
  /** Adventure: right answers in the first half of their time (they pay coins, pve FAST_COINS). */
  fast?: number;
}

export interface BattleEndMsg {
  result: "win" | "loss" | "draw";
  reason: "hp" | "rounds" | "forfeit";
  missed: MissedWord[];
  /** Entry ids answered correctly (for review-list promotion). */
  correctIds: string[];
  /** Every answer of this player (spaced repetition grades them, srs.ts); missing from older servers. */
  answers?: import("./localBattle.js").AnswerRecord[];
  practice: boolean;
  rating?: { before: number; after: number };
  coins?: { earned: number; total: number; capped: boolean };
  xp?: number;
  stats?: BattleStats;
}

export interface OpponentStatusMsg {
  connected: boolean;
}

/** Client -> server: play a card in the open round (before answering). */
export interface CardMsg {
  round: number;
  card: "shield" | "strike" | "remove";
}

/** Server -> client: a card was played. `removed` (only to its player) is the option index hidden by "remove". */
export interface CardUsedMsg {
  by: "you" | "opponent";
  card: "shield" | "strike" | "remove";
  removed?: number;
}

/** Client -> server */
export interface AnswerMsg {
  round: number;
  /** Option index, or IDK_CHOICE (-1) for "I don't know". */
  choice: number;
}

export interface QueueJoinOptions {
  token: string;
  learning: LearningLang;
  native: NativeLang;
}

export interface GuestResponse {
  userId: string;
  token: string;
  name: string;
}

export interface ProfileResponse {
  userId: string;
  name: string;
  coins: number;
  ratings: Partial<Record<LearningLang, number>>;
  gamesPlayed: number;
  earnedToday: number;
  dailyCap: number;
  /** Signed in with Google or an email link (Supabase Auth), so the progress is kept beyond this device. */
  linked?: boolean;
  xp: number;
  level: number;
  bands: Partial<Record<LearningLang, Cefr>>;
  house: HouseState;
  /** Today's daily goals and streak (design doc §6.5). */
  goals?: DailyGoalsState;
  /** Adventure: best stars per stage / boss id, per learning language. */
  adventure?: Partial<Record<LearningLang, Record<string, number>>>;
}

export const MSG = {
  matchStart: "matchStart",
  roundStart: "roundStart",
  roundResult: "roundResult",
  counterResult: "counterResult",
  battleEnd: "battleEnd",
  opponentStatus: "opponentStatus",
  answer: "answer",
  card: "card",
  cardUsed: "cardUsed",
  ping: "ping",
  pong: "pong",
  queued: "queued",
  matched: "matched",
  error: "error",
} as const;
