import type { LearningLang, WordEntry } from "@lingo/shared";
import { buildLanguageBank } from "./build.js";

// one dynamic import per language, so a bundler (the game client) ships each language as its own file
const LOADERS: Record<LearningLang, () => Promise<{ seed: string; batches: { text: string }[]; examples: Record<string, string> }>> = {
  en: () => import("./data/lang-en.js"),
  ja: () => import("./data/lang-ja.js"),
  es: () => import("./data/lang-es.js"),
  zh: () => import("./data/lang-zh.js"),
};
const pending = new Map<LearningLang, Promise<WordEntry[]>>();

/** One learning language's word bank, loaded on demand (the same entries loadSeedBank has for that language). */
export function loadLanguageBank(lang: LearningLang): Promise<WordEntry[]> {
  let p = pending.get(lang);
  if (!p) {
    p = LOADERS[lang]().then((m) => buildLanguageBank(lang, [m.seed, ...m.batches.map((b) => b.text)], m.examples));
    p.catch(() => pending.delete(lang)); // a failed download can be retried
    pending.set(lang, p);
  }
  return p;
}
