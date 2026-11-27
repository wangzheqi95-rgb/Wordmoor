/**
 * Placement quiz: 8 adaptive questions (design doc v3.6: at most 8, and skippable) that set a new player's starting CEFR
 * band for a learning language. Staircase: correct -> one level up, wrong ->
 * one level down. The band is the lowest level among the last few questions
 * that the player answered correctly at, so a lucky guess doesn't over-place.
 */
import { cefrIndex } from "./cefr.js";
import { CEFR_LEVELS, type Cefr } from "./types.js";

export const PLACEMENT_QUESTIONS = 8;

export interface PlacementState {
  levelIdx: number;
  maxIdx: number;
  asked: { level: Cefr; correct: boolean }[];
}

export function startPlacement(maxLevel: Cefr): PlacementState {
  return { levelIdx: 0, maxIdx: cefrIndex(maxLevel), asked: [] };
}

export function placementLevel(s: PlacementState): Cefr {
  return CEFR_LEVELS[s.levelIdx];
}

export function placementAnswer(s: PlacementState, correct: boolean): PlacementState {
  const asked = [...s.asked, { level: CEFR_LEVELS[s.levelIdx], correct }];
  const levelIdx = Math.max(0, Math.min(s.maxIdx, s.levelIdx + (correct ? 1 : -1)));
  return { ...s, asked, levelIdx };
}

export function placementDone(s: PlacementState): boolean {
  return s.asked.length >= PLACEMENT_QUESTIONS;
}

export function placementResult(s: PlacementState): Cefr {
  const tail = s.asked.slice(-6);
  // Highest level with at least 2 correct answers among the last 6, else A1.
  let best = 0;
  for (let i = 0; i <= s.maxIdx; i++) {
    const hits = tail.filter((a) => a.correct && cefrIndex(a.level) === i).length;
    if (hits >= 2) best = i;
  }
  return CEFR_LEVELS[best];
}
