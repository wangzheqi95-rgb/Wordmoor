/**
 * Adventure battle rules (小黑's decision B, 2026-11-28; changed by 小黑 2026-12-29: "每個單字傷害太高，還沒問完全部就
 * 贏了…血條掉到一定程度底下就可以獲勝（小於三顆星），全對才會死亡"). Used by offline adventure stages and chapter
 * bosses only; ranked / friendly PvP keep the battle.ts rules.
 * - Every question of the stage is asked. A correct answer hits for the same damage (the monster's HP / questions),
 *   so the monster falls only when every answer was right; answer speed no longer changes the damage.
 * - When the questions run out: all right = 3 stars (the monster falls); 80%+ right = 2 stars; 60%+ = 1 star; less =
 *   not cleared. Thresholds are the coordinator's starting values (PVE_PASS), to be tuned.
 * - The monster strikes back after a miss (and a boss every 3rd round, and after every answer while its shield or seal
 *   is up). Each attack opens a dodge window (QTE): dodged = no damage, hit = full damage; QTE off = half damage.
 *   The hero's HP reaching 0 ends the fight as a loss (kept as it was).
 */
export type MonsterTier = "small" | "medium" | "boss";

export interface PveRules {
  tier: MonsterTier;
  /** Questions asked, all of them. */
  rounds: number;
  heroHp: number;
  monsterHp: number;
  /** Damage of one correct answer (monsterHp / rounds). */
  base: number;
  /** Damage of the monster's attack after a miss (full, i.e. not dodged). */
  counter: number;
  /** Damage of a boss's attack that does not follow a miss (every few rounds, or while its shield / seal is up). */
  pressure: number;
  /** Bosses: also attack every N rounds whatever the answer (0 = never). */
  attackEvery: number;
  /** Dodge window (ms) of the QTE. */
  dodgeWindowMs: number;
}

export const PVE = {
  base: 10,
  heroHp: 100,
  dodgeWindowMs: 700,
} as const;

/** Share of right answers for 2 stars / 1 star (all right = 3). Starting values, coordinator 12/29. */
export const PVE_PASS = { two: 0.8, one: 0.6 } as const;

/** Per tier: questions asked, attack after a miss, a boss's other attacks. */
export const PVE_TIERS: Record<MonsterTier, { rounds: number; counter: number; pressure: number; attackEvery: number }> = {
  small: { rounds: 7, counter: 20, pressure: 0, attackEvery: 0 },
  medium: { rounds: 10, counter: 22, pressure: 0, attackEvery: 0 },
  boss: { rounds: 13, counter: 24, pressure: 12, attackEvery: 3 },
};

export function pveRules(tier: MonsterTier, overrides: Partial<PveRules> = {}): PveRules {
  const t = PVE_TIERS[tier];
  const rounds = overrides.rounds ?? t.rounds;
  return {
    tier, rounds, heroHp: PVE.heroHp, monsterHp: PVE.base * rounds, base: PVE.base,
    counter: t.counter, pressure: t.pressure, attackEvery: t.attackEvery, dodgeWindowMs: PVE.dodgeWindowMs, ...overrides,
  };
}

/** Speed share of an answer (0 = instant, 1 = at the time limit); kept for the "quick" mark, no longer damage. */
export function speedFactor(elapsedMs: number, limitMs: number): number {
  return Math.min(1, Math.max(0, elapsedMs / Math.max(1, limitMs)));
}

/**
 * Quick answers pay coins (小黑 12/29 card: speed no longer changes damage, so a right answer in the first half of
 * its time earns coins instead). Adventure battles are offline and reported by the client, so the server caps it per
 * UTC day; stars and the result never depend on it.
 */
export const FAST_COINS = { share: 0.5, perAnswer: 2, dailyCap: 60 } as const;

/** Whether a right answer counts as quick. */
export function isFast(elapsedMs: number, limitMs: number): boolean {
  return elapsedMs <= limitMs * FAST_COINS.share;
}

/** Pay for `fast` quick answers against today's counter: the coins to pay and the counter after. */
export function payFast(paidToday: { day: string; n: number } | undefined, fast: number, day: string): { coins: number; paid: { day: string; n: number } } {
  const n = paidToday?.day === day ? paidToday.n : 0;
  const coins = Math.max(0, Math.min(Math.floor(fast) * FAST_COINS.perAnswer, FAST_COINS.dailyCap - n));
  return { coins, paid: { day, n: n + coins } };
}

/** Damage of a correct answer: always the same, so only a perfect run knocks the monster out. */
export function pveDamage(rules: PveRules): number {
  return rules.base;
}

/** How the hero met the monster's attack: dodged the QTE, was hit, or played with the QTE switched off. */
export type DodgeOutcome = "dodged" | "hit" | "off";

/** Damage of an attack (`full` = after a miss, else a boss's pressure attack). */
export function counterDamage(rules: PveRules, outcome: DodgeOutcome, full = true): number {
  const d = full ? rules.counter : rules.pressure;
  return outcome === "dodged" ? 0 : outcome === "off" ? Math.ceil(d / 2) : d;
}

/** Whether the monster attacks after this round: after a miss; bosses also every `attackEvery` rounds. */
export function monsterAttacks(rules: PveRules, round: number, heroCorrect: boolean): boolean {
  return !heroCorrect || (rules.attackEvery > 0 && round % rules.attackEvery === 0);
}

/** Stars when the questions run out: by the share of right answers; 0 = not cleared (or the hero fell). */
export function pveStars(correct: number, rounds: number, heroAlive = true): number {
  if (!heroAlive || rounds <= 0) return 0;
  const r = correct / rounds;
  return correct >= rounds ? 3 : r >= PVE_PASS.two ? 2 : r >= PVE_PASS.one ? 1 : 0;
}

/** Boss phase by question number (each phase's questions are all asked): 13 questions = 4 / 4 / 5. */
export function pvePhase(round: number, rounds: number): 1 | 2 | 3 {
  const per = Math.floor(rounds / 3);
  return round <= per ? 1 : round <= 2 * per ? 2 : 3;
}

/** Adventure stage index (0-5) -> tier: stages 1-4 small, 5-6 medium. */
export const tierForStage = (index: number): MonsterTier => (index < 4 ? "small" : "medium");
