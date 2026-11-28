/**
 * Adventure battle rules (小黑's decision B, 2026-11-28 22:57; design doc §22). Used by offline adventure stages and
 * chapter bosses only; ranked / friendly PvP keep the battle.ts rules.
 * - A correct answer is the hero's attack; a wrong answer, "I don't know" or a timeout misses.
 *   Damage = base x speed factor (faster = harder hit).
 * - Monsters have HP by tier: small ~4 hits, medium ~6-7, boss ~10 (at an average speed). Out of questions before it
 *   falls = a loss.
 * - The monster strikes back after a miss; a boss also attacks every 3rd round. Each attack opens a short dodge
 *   window (QTE): dodged = no damage, hit = full damage; with the QTE switched off (accessibility) = half damage.
 * - The hero's HP reaching 0 is a loss too. Stars: by HP left and average answer speed.
 * Numbers tuned by simulation (docs/simulation-pve.md): a player with 75% right answers at a medium speed wins ~90%
 * of small-monster fights and ~60% of boss fights.
 */
export type MonsterTier = "small" | "medium" | "boss";

export interface PveRules {
  tier: MonsterTier;
  /** Questions available; the monster must fall within these. */
  rounds: number;
  heroHp: number;
  monsterHp: number;
  /** Damage of one hit at speed factor 1. */
  base: number;
  /** Damage of the monster's attack (full, i.e. not dodged). */
  counter: number;
  /** Bosses: also attack every N rounds whatever the answer (0 = never). */
  attackEvery: number;
  /** Dodge window (ms) of the QTE. */
  dodgeWindowMs: number;
}

export const PVE = {
  base: 10,
  heroHp: 100,
  /** Speed factor at an instant answer / at the time limit (linear in between). */
  speedMax: 1.3,
  speedMin: 0.7,
  dodgeWindowMs: 700,
} as const;

/** Per tier: hits to knock it out (at speed factor ~1), questions available, its attack damage, extra attacks. */
export const PVE_TIERS: Record<MonsterTier, { hits: number; rounds: number; counter: number; attackEvery: number }> = {
  small: { hits: 4, rounds: 7, counter: 20, attackEvery: 0 },
  medium: { hits: 6.5, rounds: 10, counter: 22, attackEvery: 0 },
  boss: { hits: 10, rounds: 13, counter: 24, attackEvery: 3 },
};

export function pveRules(tier: MonsterTier, overrides: Partial<PveRules> = {}): PveRules {
  const t = PVE_TIERS[tier];
  return {
    tier, rounds: t.rounds, heroHp: PVE.heroHp, monsterHp: Math.round(PVE.base * t.hits), base: PVE.base,
    counter: t.counter, attackEvery: t.attackEvery, dodgeWindowMs: PVE.dodgeWindowMs, ...overrides,
  };
}

/** Speed factor for an answer after `elapsedMs` of a `limitMs` question (faster = bigger). */
export function speedFactor(elapsedMs: number, limitMs: number): number {
  const f = Math.min(1, Math.max(0, elapsedMs / Math.max(1, limitMs)));
  return PVE.speedMax - (PVE.speedMax - PVE.speedMin) * f;
}

export function pveDamage(rules: PveRules, elapsedMs: number, limitMs: number): number {
  return Math.max(1, Math.round(rules.base * speedFactor(elapsedMs, limitMs)));
}

/** How the hero met the monster's attack: dodged the QTE, was hit, or played with the QTE switched off. */
export type DodgeOutcome = "dodged" | "hit" | "off";

export function counterDamage(rules: PveRules, outcome: DodgeOutcome): number {
  return outcome === "dodged" ? 0 : outcome === "off" ? Math.ceil(rules.counter / 2) : rules.counter;
}

/** Whether the monster attacks after this round: after a miss; bosses also every `attackEvery` rounds. */
export function monsterAttacks(rules: PveRules, round: number, heroCorrect: boolean): boolean {
  return !heroCorrect || (rules.attackEvery > 0 && round % rules.attackEvery === 0);
}

/**
 * Stars for a win: 1 for winning, +1 with at least half the HP left, +1 when correct answers averaged under 40% of
 * the time limit (speed). A loss gives 0.
 */
export function pveStars(won: boolean, heroHpLeft: number, heroHp: number, avgSpeedFraction: number | null): number {
  if (!won) return 0;
  return 1 + (heroHpLeft >= heroHp / 2 ? 1 : 0) + (avgSpeedFraction !== null && avgSpeedFraction <= 0.4 ? 1 : 0);
}

/** Adventure stage index (0-5) -> tier: stages 1-4 small, 5-6 medium. */
export const tierForStage = (index: number): MonsterTier => (index < 4 ? "small" : "medium");
