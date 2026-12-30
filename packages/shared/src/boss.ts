/**
 * Chapter bosses (design doc §5.2.1, §5.2.3 rule 6): three phases, and different question types break
 * different defences. Played offline on the normal battle engine (BattleSession `boss` option); the chapter
 * map (M10) will start them later.
 *   phase 1 (boss HP above 2/3): recognise the word ("see the word, pick the meaning")
 *   phase 2 (2/3 .. 1/3): listening and sentence fill; a "mute shield" halves your damage until a listening
 *           question is answered correctly
 *   phase 3 (below 1/3): everything mixed, plus spelling questions; the boss answers faster and puts up a
 *           "seal" that cuts your damage like the shield until a spelling question is answered correctly
 *           (breaking it hits for SEAL_BREAK_BONUS)
 * You must knock the boss out within the round limit; if it is still standing at the end, it wins.
 */
import type { BotProfile } from "./bot.js";
import type { QuestionKind } from "./quiz.js";

export interface BossSpec {
  id: string;
  /** i18n key of the boss name. */
  nameKey: string;
  sprite: string;
  hp: number;
  /** Round limit (design doc: bosses get 2 more than a normal match). */
  rounds: number;
  bot: BotProfile;
  /** Phase 3: the boss answers this much faster. */
  frenzySpeed: number;
  /** Phase 2 shield: share of your damage that gets through until it breaks. */
  shieldFactor: number;
  /** Phase 3 seal: share of your damage that gets through until a spelling answer breaks it (milder than the shield). */
  sealFactor?: number;
}

export const BOSSES: Record<string, BossSpec> = {
  gatekeeper: {
    id: "gatekeeper", nameKey: "boss.gatekeeper", sprite: "gatekeeper",
    hp: 140, rounds: 12, bot: { rating: 1100, accuracy: 0.55, meanMs: 4500 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 1 boss 早餐大廚 (art thread 2026-12-23): the gatekeeper's numbers, its own art
  breakfastChef: {
    id: "breakfastChef", nameKey: "boss.breakfastChef", sprite: "breakfastChef",
    hp: 140, rounds: 12, bot: { rating: 1100, accuracy: 0.55, meanMs: 4500 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 2 boss: a little tougher (more HP, better answers); C art is requested (stone golem stands in)
  clockkeeper: {
    id: "clockkeeper", nameKey: "boss.clockkeeper", sprite: "clockkeeper",
    hp: 150, rounds: 12, bot: { rating: 1150, accuracy: 0.58, meanMs: 4300 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 3 boss: one step tougher again (docs/simulation-boss.md); C art is requested
  stationmaster: {
    id: "stationmaster", nameKey: "boss.stationmaster", sprite: "stationmaster",
    hp: 155, rounds: 12, bot: { rating: 1200, accuracy: 0.6, meanMs: 4200 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 4 boss: another small step up (docs/simulation-boss.md); C art is requested
  seasonKeeper: {
    id: "seasonKeeper", nameKey: "boss.seasonKeeper", sprite: "seasonKeeper",
    hp: 160, rounds: 12, bot: { rating: 1250, accuracy: 0.61, meanMs: 4200 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 5 boss: the proposed entry from the draft (one more small step)
  fogCaptain: {
    id: "fogCaptain", nameKey: "boss.fogCaptain", sprite: "fogCaptain",
    hp: 165, rounds: 12, bot: { rating: 1300, accuracy: 0.62, meanMs: 4100 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 6 boss 水豚老仙人 (12/30 小黑: no human monsters; replaced 溫泉老仙人): one more small step
  capybaraSage: {
    id: "capybaraSage", nameKey: "boss.capybaraSage", sprite: "capybaraSage",
    hp: 170, rounds: 12, bot: { rating: 1350, accuracy: 0.63, meanMs: 4000 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
  // chapter 7 boss 衣櫃管家
  wardrobeKeeper: {
    id: "wardrobeKeeper", nameKey: "boss.wardrobeKeeper", sprite: "wardrobeKeeper",
    hp: 175, rounds: 12, bot: { rating: 1400, accuracy: 0.64, meanMs: 3900 }, frenzySpeed: 0.75, shieldFactor: 0.6, sealFactor: 0.8,
  },
};

export type BossPhase = 1 | 2 | 3;
export type BossEvent = "phase2" | "phase3" | "shieldBroken" | "sealBroken";

/** Boss state the client is told about each round. */
export interface BossInfo { phase: BossPhase; shield: boolean; seal?: boolean; event?: BossEvent }

/** Extra damage when a correct spelling answer breaks the phase-3 seal. */
export const SEAL_BREAK_BONUS = 8;

export function bossPhase(hp: number, maxHp: number): BossPhase {
  const f = hp / maxHp;
  return f > 2 / 3 ? 1 : f > 1 / 3 ? 2 : 3;
}

/** Question type for a boss round: phase 1 recognition, phase 2 listening / fill alternating, phase 3 mixed. */
export function bossKind(phase: BossPhase, round: number, rng: () => number): QuestionKind {
  if (phase === 1) return "meaning";
  if (phase === 2) return round % 2 === 0 ? "listen" : "fill";
  const all: QuestionKind[] = ["meaning", "listen", "fill", "spell"];
  return all[Math.floor(rng() * all.length)];
}
