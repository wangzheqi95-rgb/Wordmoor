import type { LearningLang, WordEntry } from "@lingo/shared";
import { EXTRA_EXAMPLES } from "./data/examples.js";
import { EXTRA_TOPICS } from "./data/topics.js";
import { parseRows } from "./schema.js";

/** Parse one language's sources (seed first, then its batches) and fill in the examples and topics kept apart. */
export function buildLanguageBank(lang: LearningLang, sources: readonly string[], examples: Readonly<Record<string, string>>): WordEntry[] {
  const out = sources.flatMap((t) => parseRows(lang, t));
  // older seed rows have no example column: add the ones written since (data/examples.ts)
  // (examples-*.ts: the rest of the old seed rows, 2026-11-28, status draft)
  for (const e of out) { const x = EXTRA_EXAMPLES[e.id] ?? examples[e.id]; if (!e.example && x) e.example = x; }
  // older seed rows without a topic tag (data/topics.ts): same-topic wrong options need one
  for (const e of out) if (EXTRA_TOPICS[e.id] && !(e.tags ?? []).some((t) => t.startsWith("topic:"))) e.tags = [...(e.tags ?? []), `topic:${EXTRA_TOPICS[e.id]}`];
  return out;
}
