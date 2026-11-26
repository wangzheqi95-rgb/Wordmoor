/**
 * Account level (XP). Used ONLY for unlocks (houses, furniture tiers, town
 * areas) — never for matchmaking, which uses rating + CEFR band.
 */
export const XP = {
  win: 30,
  draw: 20,
  loss: 12,
  botMultiplier: 0.5,
  /** Answered rounds needed to earn XP (same idea as coin anti-idle rule). */
  minAnsweredRounds: 3,
  maxLevel: 60,
};

/** Total XP needed to reach `level` (level 1 = 0 XP). Gently quadratic. */
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(level, XP.maxLevel)) - 1;
  return 50 * l * l + 100 * l;
}

export function levelForXp(xp: number): number {
  let lvl = 1;
  while (lvl < XP.maxLevel && xp >= xpForLevel(lvl + 1)) lvl++;
  return lvl;
}

export function xpForMatch(result: "win" | "loss" | "draw", vsBot: boolean, answeredRounds: number): number {
  if (answeredRounds < XP.minAnsweredRounds) return 0;
  const base = result === "win" ? XP.win : result === "draw" ? XP.draw : XP.loss;
  return Math.floor(vsBot ? base * XP.botMultiplier : base);
}
