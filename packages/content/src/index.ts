import type { LearningLang, WordEntry } from "@lingo/shared";
import en from "./data/en.js";
import es from "./data/es.js";
import ja from "./data/ja.js";
import zh from "./data/zh.js";
import { BATCHES } from "./data/batches.js";
import { EXTRA_EXAMPLES } from "./data/examples.js";
import { EXTRA_TOPICS } from "./data/topics.js";
import { EXAMPLES_EN } from "./data/examples-en.js";
import { EXAMPLES_ES } from "./data/examples-es.js";
import { EXAMPLES_JA } from "./data/examples-ja.js";
import { EXAMPLES_ZH } from "./data/examples-zh.js";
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
    // (examples-*.ts: the rest of the old seed rows, 2026-11-28, status draft)
    const extra: Record<string, string> = { ...EXAMPLES_EN, ...EXAMPLES_ES, ...EXAMPLES_JA, ...EXAMPLES_ZH, ...EXTRA_EXAMPLES };
    for (const e of cached) if (!e.example && extra[e.id]) e.example = extra[e.id];
    // older seed rows without a topic tag (data/topics.ts): same-topic wrong options need one
    for (const e of cached) if (EXTRA_TOPICS[e.id] && !(e.tags ?? []).some((t) => t.startsWith("topic:"))) e.tags = [...(e.tags ?? []), `topic:${EXTRA_TOPICS[e.id]}`];
  }
  return cached;
}
