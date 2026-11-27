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
