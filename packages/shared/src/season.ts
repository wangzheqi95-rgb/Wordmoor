/**
 * Ranked seasons: fixed-length windows from an epoch. At the start of a new
 * season every rating is pulled halfway back towards the initial rating, so
 * ladders stay fresh without wiping progress.
 */
import { ELO } from "./elo.js";

export const SEASON = {
  /** Season 1 starts here (UTC). */
  epoch: Date.UTC(2026, 10, 1),
  lengthDays: 56,
  /** Fraction of (rating - initial) kept at a season change. */
  carryOver: 0.5,
};

const DAY = 86_400_000;

export function seasonAt(ts: number): number {
  return Math.max(1, Math.floor((ts - SEASON.epoch) / (SEASON.lengthDays * DAY)) + 1);
}

export function seasonBounds(id: number): { start: number; end: number } {
  const start = SEASON.epoch + (id - 1) * SEASON.lengthDays * DAY;
  return { start, end: start + SEASON.lengthDays * DAY };
}

export function daysLeftInSeason(ts: number): number {
  return Math.max(0, Math.ceil((seasonBounds(seasonAt(ts)).end - ts) / DAY));
}

export function softReset(rating: number): number {
  return Math.round(ELO.initial + (rating - ELO.initial) * SEASON.carryOver);
}
