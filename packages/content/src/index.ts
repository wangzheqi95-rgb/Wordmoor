import type { LearningLang, WordEntry } from "@lingo/shared";
import en from "./data/en.js";
import es from "./data/es.js";
import ja from "./data/ja.js";
import zh from "./data/zh.js";
import { BATCHES } from "./data/batches.js";
import { EXAMPLES_EN } from "./data/examples-en.js";
import { EXAMPLES_ES } from "./data/examples-es.js";
import { EXAMPLES_JA } from "./data/examples-ja.js";
import { EXAMPLES_ZH } from "./data/examples-zh.js";
import { buildLanguageBank } from "./build.js";

export * from "./schema.js";
export * from "./validate.js";
export { loadLanguageBank, loadLanguageLevels, type LanguageLevels } from "./lazy.js";

export const SEED_SOURCES: Record<LearningLang, string> = { en, ja, es, zh };

/** All source texts per language: the original seed plus the v2 batches (docs/wordbank-plan.md). */
export function sourcesFor(lang: LearningLang): string[] {
  return [SEED_SOURCES[lang], ...BATCHES.filter((b) => b.lang === lang).map((b) => b.text)];
}

let cached: WordEntry[] | null = null;

/** The full seed word bank (all learning languages). The game client uses loadLanguageBank (lazy.ts) instead. */
export function loadSeedBank(): WordEntry[] {
  if (!cached) {
    const examples: Record<string, string> = { ...EXAMPLES_EN, ...EXAMPLES_ES, ...EXAMPLES_JA, ...EXAMPLES_ZH };
    cached = (Object.keys(SEED_SOURCES) as LearningLang[]).flatMap((l) => buildLanguageBank(l, sourcesFor(l), examples));
  }
  return cached;
}
