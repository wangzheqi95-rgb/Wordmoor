/**
 * Adventure chapters (design doc §5.2.2 / §5.2.3, milestone M10). A chapter has a life theme, 12 new words
 * introduced 3 at a time (stages 1-4), two mixed stages (5-6) and the chapter boss. Monsters also answer, so
 * every hit has a reason; their HP and skill rise through the chapter. Played offline on the normal engine.
 * Stars: win / 80%+ correct / no timeouts.
 */
import type { BotProfile } from "./bot.js";
import type { BattleStats } from "./protocol.js";
import type { LearningLang } from "./types.js";

export interface StageSpec {
  id: string;
  /** Monster sprite key (monsters.ts) and its i18n name key. */
  monster: string;
  hp: number;
  bot: BotProfile;
  /** Indexes into the chapter's word list introduced (with new-word cards) before this stage. */
  newWords: number[];
}

export interface ChapterSpec {
  id: string;
  titleKey: string;
  /** The chapter's words per learning language (lemmas; each must exist at A1 in the bank). */
  words: Record<LearningLang, string[]>;
  stages: StageSpec[];
  /** Boss id (boss.ts) unlocked after the last stage. */
  boss: string;
  /** Furniture given once for beating the chapter boss (design doc §5.2.2), plus the chapter badge. */
  rewardItem: string;
}

export const CHAPTERS: ChapterSpec[] = [
  {
    id: "ch1",
    titleKey: "adv.ch1",
    // food & drink first (design doc §5.2.2 example: "my daily life"); the same 12 meanings in each language
    words: {
      en: ["water", "milk", "tea", "bread", "egg", "rice", "apple", "fruit", "fish", "meat", "coffee", "breakfast"],
      ja: ["水", "牛乳", "お茶", "パン", "卵", "ご飯", "りんご", "果物", "魚", "肉", "コーヒー", "朝ご飯"],
      es: ["agua", "leche", "té", "pan", "huevo", "arroz", "manzana", "fruta", "pescado", "carne", "café", "desayuno"],
      zh: ["水", "牛奶", "茶", "面包", "鸡蛋", "米饭", "苹果", "水果", "鱼", "肉", "咖啡", "早饭"],
    },
    stages: [
      { id: "1-1", monster: "paperBat", hp: 60, bot: { rating: 900, accuracy: 0.4, meanMs: 5000 }, newWords: [0, 1, 2] },
      { id: "1-2", monster: "grimoire", hp: 70, bot: { rating: 920, accuracy: 0.42, meanMs: 4800 }, newWords: [3, 4, 5] },
      { id: "1-3", monster: "candleGhost", hp: 80, bot: { rating: 950, accuracy: 0.45, meanMs: 4600 }, newWords: [6, 7, 8] },
      { id: "1-4", monster: "quillOwl", hp: 90, bot: { rating: 980, accuracy: 0.48, meanMs: 4400 }, newWords: [9, 10, 11] },
      { id: "1-5", monster: "waxCrab", hp: 100, bot: { rating: 1000, accuracy: 0.5, meanMs: 4200 }, newWords: [] },
      { id: "1-6", monster: "stoneGolem", hp: 110, bot: { rating: 1050, accuracy: 0.52, meanMs: 4200 }, newWords: [] },
    ],
    boss: "gatekeeper",
    rewardItem: "harvest_basket",
  },
];

export const STAGE_ROUNDS = 10;
/** New words of the stage are asked this much more often than the chapter's other words. */
export const NEW_WORD_WEIGHT = 5;

/** Stars for a finished stage: win, 80%+ of rounds right, no timeouts. */
export function stageStars(win: boolean, stats: BattleStats): number {
  if (!win) return 0;
  let s = 1;
  if (stats.rounds > 0 && stats.correct / stats.rounds >= 0.8) s++;
  if ((stats.timeouts ?? 0) === 0) s++;
  return s;
}

/** A stage is open when it is the first one or the previous stage has at least one star. */
export function stageUnlocked(chapter: ChapterSpec, index: number, stars: Readonly<Record<string, number>>): boolean {
  return index === 0 || (stars[chapter.stages[index - 1].id] ?? 0) > 0;
}

export const bossUnlocked = (chapter: ChapterSpec, stars: Readonly<Record<string, number>>): boolean =>
  (stars[chapter.stages[chapter.stages.length - 1].id] ?? 0) > 0;

/**
 * First-clear rewards (design doc §10.2: one-time 50-200 coins, outside the daily battle cap). Stages are played
 * offline and reported by the client, so the amounts are small and paid once per stage: at most
 * 6 x 50 + 200 = 500 coins per chapter per account.
 */
export const ADVENTURE_REWARDS = { stage: 50, boss: 200 } as const;

/** Every stage id and boss id ("ch1-boss") with its first-clear reward. */
export function adventureRewardFor(id: string): number | null {
  for (const ch of CHAPTERS) {
    if (ch.stages.some((s) => s.id === id)) return ADVENTURE_REWARDS.stage;
    if (id === `${ch.id}-boss`) return ADVENTURE_REWARDS.boss;
  }
  return null;
}

/** Record a clear: keeps the best stars; returns the coins to pay (only the first time). */
export function recordClear(stars: Record<string, number>, id: string, got: number): number {
  const reward = adventureRewardFor(id);
  if (reward === null || !Number.isInteger(got) || got < 1 || got > 3) return 0;
  const first = !(stars[id] > 0);
  stars[id] = Math.max(stars[id] ?? 0, got);
  return first ? reward : 0;
}

/** The furniture a first clear gives (chapter boss only), or null. */
export function clearRewardItem(id: string): string | null {
  const ch = CHAPTERS.find((c) => id === `${c.id}-boss`);
  return ch ? ch.rewardItem : null;
}
