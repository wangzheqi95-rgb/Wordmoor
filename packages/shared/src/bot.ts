import type { Rng } from "./rng.js";
import { IDK_CHOICE, type BattleConfig } from "./battle.js";

export interface BotProfile {
  rating: number;
  /** Probability of choosing the correct option. */
  accuracy: number;
  /** Typical answer time in ms. */
  meanMs: number;
}

/**
 * Bot difficulty follows the player's rating so new players face gentle bots
 * and strong players face sharp ones. Clamped so a bot is never perfect.
 */
export function botProfileFor(playerRating: number): BotProfile {
  const t = Math.max(0, Math.min(1, (playerRating - 800) / 1000)); // 800 -> 0, 1800 -> 1
  return {
    rating: Math.round(playerRating + (t - 0.5) * 50),
    accuracy: 0.55 + 0.37 * t,
    meanMs: 4200 - 2400 * t,
  };
}

export interface BotAnswer {
  choice: number | null;
  elapsedMs: number;
}

export function botAnswer(profile: BotProfile, correctIndex: number, optionCount: number, cfg: BattleConfig, rng: Rng): BotAnswer {
  // Small chance to "freeze" and time out.
  if (rng() < 0.03) return { choice: null, elapsedMs: cfg.roundTimeMs };
  const jitter = (rng() + rng() + rng()) / 3; // ~bell-shaped 0..1
  const elapsedMs = Math.round(Math.min(cfg.roundTimeMs - 300, Math.max(700, profile.meanMs * (0.5 + jitter))));
  if (rng() < profile.accuracy) return { choice: correctIndex, elapsedMs };
  // When unsure, a bot sometimes admits it (like players should) instead of guessing.
  if (rng() < 0.35) return { choice: IDK_CHOICE, elapsedMs };
  let wrong = Math.floor(rng() * (optionCount - 1));
  if (wrong >= correctIndex) wrong += 1;
  return { choice: wrong, elapsedMs };
}
