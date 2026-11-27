import type { LearningLang, WordEntry } from "@lingo/shared";
import en from "./data/en.js";
import es from "./data/es.js";
import ja from "./data/ja.js";
import zh from "./data/zh.js";
import { BATCHES } from "./data/batches.js";
import { EXTRA_EXAMPLES } from "./data/examples.js";
import { parseRows } from "./schema.js";

export * from "./schema.js";
export * from "./validate.js";

export const SEED_SOURCES: Record<LearningLang, string> = { en, ja, es, zh };

/** All source texts per language: the original seed plus the v2 batches (docs/wordbank-plan.md). */
export function sourcesFor(lang: LearningLang): string[] {
  return [SEED_SOURCES[lang], ...BATCHES.filter((b) => b.lang === lang).map((b) => b.text)];
}

let cached: WordEntry[] | null = null;

/** The full seed word bank (all learning languages). */
export function loadSeedBank(): WordEntry[] {
  if (!cached) {
    cached = (Object.keys(SEED_SOURCES) as LearningLang[]).flatMap((l) => sourcesFor(l).flatMap((t) => parseRows(l, t)));
    // older seed rows have no example column: add the ones written since (data/examples.ts)
    for (const e of cached) if (!e.example && EXTRA_EXAMPLES[e.id]) e.example = EXTRA_EXAMPLES[e.id];
  }
  return cached;
}
