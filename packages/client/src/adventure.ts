/** Client side of adventure chapters: the chapter's words as entry ids, and stars kept on this device. */
import { CHAPTERS, type ChapterSpec, type LearningLang, type StageSpec, type WordEntry } from "@lingo/shared";
import { BANK } from "./bank";
import { save, state } from "./state";

export function chapterById(id: string): ChapterSpec | undefined { return CHAPTERS.find((c) => c.id === id); }

export function findStage(stageId: string): { chapter: ChapterSpec; stage: StageSpec; index: number } | null {
  for (const chapter of CHAPTERS) {
    const index = chapter.stages.findIndex((s) => s.id === stageId);
    if (index >= 0) return { chapter, stage: chapter.stages[index], index };
  }
  return null;
}

/** The chapter's word entries for a learning language (in chapter order). */
export function chapterWords(chapter: ChapterSpec, lang: LearningLang): WordEntry[] {
  return chapter.words[lang].map((lemma) => BANK.find((e) => e.lang === lang && e.lemma === lemma)).filter((e): e is WordEntry => !!e);
}

export function starsFor(lang: LearningLang): Record<string, number> {
  return state.adventure?.[lang] ?? {};
}

/** Keep the best result for a stage. */
export function recordStars(lang: LearningLang, stageId: string, stars: number): void {
  state.adventure ??= {};
  const m = (state.adventure[lang] ??= {});
  m[stageId] = Math.max(m[stageId] ?? 0, stars);
  save();
}

/** Merge stars from the server (another device) into this device's; returns true if anything changed. */
export function mergeStars(lang: LearningLang, server: Record<string, number> | undefined): boolean {
  if (!server) return false;
  let changed = false;
  for (const [id, n] of Object.entries(server)) {
    if (n > (starsFor(lang)[id] ?? 0)) { recordStars(lang, id, n); changed = true; }
  }
  return changed;
}

/**
 * Clears made on this device that the server has not got yet (played while offline): send them in unlock order
 * (the server refuses out-of-order clears), so first-clear coins and the chapter furniture still arrive.
 */
export async function pushLocalClears(lang: LearningLang, server: Record<string, number> | undefined, send: (id: string, stars: number) => Promise<{ error?: string }>): Promise<number> {
  const local = starsFor(lang), have = server ?? {};
  let sent = 0;
  for (const ch of CHAPTERS) {
    for (const id of [...ch.stages.map((s) => s.id), `${ch.id}-boss`]) {
      if ((local[id] ?? 0) <= (have[id] ?? 0)) continue;
      const r = await send(id, local[id]);
      if (r.error) return sent; // offline again, or out of order: try next time
      sent++;
    }
  }
  return sent;
}
