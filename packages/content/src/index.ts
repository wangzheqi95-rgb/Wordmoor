import type { LearningLang, WordEntry } from "@lingo/shared";
import en from "./data/en.js";
import es from "./data/es.js";
import ja from "./data/ja.js";
import zh from "./data/zh.js";
import { parseRows } from "./schema.js";

export * from "./schema.js";
export * from "./validate.js";

export const SEED_SOURCES: Record<LearningLang, string> = { en, ja, es, zh };

let cached: WordEntry[] | null = null;

/** The full seed word bank (all learning languages). */
export function loadSeedBank(): WordEntry[] {
  if (!cached) {
    cached = (Object.keys(SEED_SOURCES) as LearningLang[]).flatMap((l) => parseRows(l, SEED_SOURCES[l]));
  }
  return cached;
}
