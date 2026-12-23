import { loadLanguageBank, loadLanguageLevels, type LanguageLevels } from "@lingo/content/lazy";
import type { LearningLang, WordEntry } from "@lingo/shared";

/**
 * Offline word bank. Online battles use the server's copy. With 10,000+ words per language the client loads only the
 * languages it needs (each is its own file): ensureBank runs before any scene that asks questions (boot, language pick).
 */
export const BANK: WordEntry[] = [];
const loaded = new Set<LearningLang>();

export async function ensureBank(lang: LearningLang): Promise<void> {
  if (loaded.has(lang)) return;
  const [words, levels] = await Promise.all([loadLanguageBank(lang), loadLanguageLevels(lang)]);
  if (loaded.has(lang)) return;
  loaded.add(lang);
  BANK.push(...words);
  LEVELS[lang] = levels;
}

/** Fog-tier stage words per learning language (loaded with its words). */
export const LEVELS: Partial<Record<LearningLang, LanguageLevels>> = {};
