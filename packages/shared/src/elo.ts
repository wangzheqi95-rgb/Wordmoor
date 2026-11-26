/** Standard Elo with a K-factor that is larger for new players. */
export const ELO = {
  initial: 1000,
  kNew: 40,
  kNormal: 24,
  /** Games played before a player uses kNormal. */
  provisionalGames: 20,
  /** Bot games move rating with this K (small, and never above kNormal / 3). */
  kBot: 8,
  floor: 100,
};

export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + Math.pow(10, (rb - ra) / 400));
}

export function kFactor(gamesPlayed: number, vsBot: boolean): number {
  if (vsBot) return ELO.kBot;
  return gamesPlayed < ELO.provisionalGames ? ELO.kNew : ELO.kNormal;
}

/** score: 1 win, 0.5 draw, 0 loss. Returns the new rating (rounded). */
export function updateRating(rating: number, opponent: number, score: number, k: number): number {
  return Math.max(ELO.floor, Math.round(rating + k * (score - expectedScore(rating, opponent))));
}
