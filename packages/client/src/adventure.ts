/** Client side of adventure chapters: the chapter's words as entry ids, and stars kept on this device. */
import { baseId, bossStarId, CHAPTERS, FOG_TIERS, fogTierOf, fogTitleKey, type I18nKey, stageAtTier, withTier, type ChapterSpec, type LearningLang, type StageSpec, type WordEntry } from "@lingo/shared";
import { BANK, LEVELS } from "./bank";
import { save, state } from "./state";
import { t } from "./i18n";

/** The title earned by beating a chapter's boss at a fog tier ("麵包谷・濃霧行者"). */
export function fogTitle(chapter: ChapterSpec, tier: number): string {
  const place = (t(chapter.titleKey as I18nKey).split(/[・·]/).pop() ?? "").trim();
  return t("title.of", { place, title: t(fogTitleKey(tier) as I18nKey) });
}

/** A chapter by id; a tier suffix ("ch1@2", a boss fight under tier-2 fog) is ignored. */
export function chapterById(id: string): ChapterSpec | undefined { const b = baseId(id); return CHAPTERS.find((c) => c.id === b); }

/** A stage by id, tier included ("1-2@1": stage 1-2 under tier-1 fog, its monster a little tougher). */
export function findStage(stageId: string): { chapter: ChapterSpec; stage: StageSpec; index: number; tier: number } | null {
  const id = baseId(stageId), tier = fogTierOf(stageId);
  for (const chapter of CHAPTERS) {
    const index = chapter.stages.findIndex((s) => s.id === id);
    if (index >= 0) return { chapter, stage: stageAtTier(chapter.stages[index], tier), index, tier };
  }
  return null;
}

const entry = (lang: LearningLang, lemma: string) => BANK.find((e) => e.lang === lang && e.lemma === lemma);
const entries = (lang: LearningLang, lemmas: readonly string[]) => lemmas.map((l) => entry(lang, l)).filter((e): e is WordEntry => !!e);

/**
 * The words of a stage (index 0-5) or of the boss (index -1) under fog tier >= 1: own = the monster's name words (asked
 * most and shouted), pool = the rest of its words. Mixed stages take two single stages' words; the boss all four.
 * Null when the tier's table is missing (tier 0 uses the chapter's own 12 words).
 */
export function tierStageWords(chapter: ChapterSpec, index: number, tier: number, lang: LearningLang): { own: WordEntry[]; pool: WordEntry[] } | null {
  const t = LEVELS[lang]?.[chapter.id]?.[tier];
  if (!t || tier < 1) return null;
  const from = index < 0 ? [0, 1, 2, 3] : index < 4 ? [index] : index === 4 ? [0, 1] : [2, 3];
  return { own: entries(lang, from.flatMap((k) => t[k][0])), pool: entries(lang, from.flatMap((k) => t[k][1])) };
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
  for (const ch of CHAPTERS) for (let tier = 0; tier < FOG_TIERS; tier++) {
    for (const id of [...ch.stages.map((s) => withTier(s.id, tier)), bossStarId(ch.id, tier)]) {
      if ((local[id] ?? 0) <= (have[id] ?? 0)) continue;
      const r = await send(id, local[id]);
      if (r.error) return sent; // offline again, or out of order: try next time
      sent++;
    }
  }
  return sent;
}
