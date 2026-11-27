import {
  detectNativeLang, isAgeGroup, isCefr, isLearningLang, isNativeLang, RAMPS, type AgeGroup, type AvatarConfig, type Cefr, type ColorChannel, type LearningLang, type NativeLang, type OfflineBattleEntry, type ReviewItem,
} from "@lingo/shared";

/** Locally persisted player state (settings + offline progress). */
export interface LocalState {
  native: NativeLang;
  learning: LearningLang | null;
  /** CEFR band per learning language, set by the placement quiz. */
  bands: Partial<Record<LearningLang, Cefr>>;
  review: Partial<Record<LearningLang, ReviewItem[]>>;
  /** Guest account issued by the server (online play). */
  account: { userId: string; token: string; name: string } | null;
  settings: ClientSettings;
  /** The player's look (made on the avatar page); null until made. */
  avatar: AvatarConfig | null;
  /** Age group from the age check on the title page (design doc §1.1); only the group is kept. */
  ageGroup?: AgeGroup;
  /** When it was answered (it cannot be re-answered on this device within a day). */
  ageSetAt?: number;
  /** Adventure progress: best stars per stage id per learning language (kept on this device for now). */
  adventure?: Partial<Record<LearningLang, Record<string, number>>>;
  /** Offline adventure battles not yet sent to the friends' weekly board (sent when next online). */
  pendingWeekly?: OfflineBattleEntry[];
}

export interface ClientSettings {
  sound: boolean;
  volume: number;
  /** Show other players' free-text chat bubbles in town. */
  chatFreeText: boolean;
  /** Show kana/pinyin readings under prompt words. */
  showReading: boolean;
  /** Background music on/off and its own volume (separate from sound effects). */
  music: boolean;
  musicVolume: number;
  /** Listening questions (off = they are shown as normal "see the word" questions). */
  listening: boolean;
  /** Character art: "a" = style A (classic two-head-tall, art direction C) or "classic" = the earlier hero. */
  charStyle: "a" | "classic";
  /** Fewer moving effects: no screen shake, no blinking hit flash, no drifting backgrounds (default: the OS setting). */
  reduceMotion: boolean;
  /** Single-player answer time: 1 (standard), 1.5 or 2. Online battles always use the standard time. */
  timeScale: number;
}

const prefersReducedMotion = (): boolean => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const DEFAULT_SETTINGS: ClientSettings = { sound: true, volume: 0.8, chatFreeText: true, showReading: true, music: true, musicVolume: 0.5, listening: true, charStyle: "a", reduceMotion: prefersReducedMotion(), timeScale: 1 };

/** Whether decorative motion (shake, blinking, drifting) may play (accessibility setting). */
export const motionOK = (): boolean => !state.settings.reduceMotion;

/**
 * `?profile=name` keeps a separate local profile (and guest account) per tab,
 * so two tabs on one machine can play each other during development.
 */
const PROFILE = new URLSearchParams(location.search).get("profile")?.replace(/[^\w-]/g, "").slice(0, 20) ?? "";
const KEY = PROFILE ? `wordmoor.state.v1.${PROFILE}` : "wordmoor.state.v1";

function defaults(): LocalState {
  return { native: detectNativeLang(navigator.language), learning: null, bands: {}, review: {}, account: null, settings: { ...DEFAULT_SETTINGS }, avatar: null };
}

function load(): LocalState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const s = { ...defaults(), ...JSON.parse(raw) } as LocalState;
    s.settings = { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) };
    if (![1, 1.5, 2].includes(s.settings.timeScale)) s.settings.timeScale = 1;
    if (!isNativeLang(s.native)) s.native = defaults().native;
    if (s.learning !== null && !isLearningLang(s.learning)) s.learning = null;
    for (const [k, v] of Object.entries(s.bands)) if (!isCefr(v)) delete s.bands[k as LearningLang];
    if (!validAvatar(s.avatar)) s.avatar = null;
    if (s.ageGroup !== undefined && !isAgeGroup(s.ageGroup)) delete s.ageGroup;
    if (s.pendingWeekly !== undefined && !Array.isArray(s.pendingWeekly)) delete s.pendingWeekly;
    return s;
  } catch {
    return defaults();
  }
}

/** A stored look is kept only if every field has the right type and every colour index exists. */
export function validAvatar(a: unknown): a is AvatarConfig {
  const v = a as AvatarConfig;
  if (!v || typeof v !== "object") return false;
  if (!["hair", "eyes", "top", "bottom", "shoes", "accessory"].every((k) => typeof (v as unknown as Record<string, unknown>)[k] === "string")) return false;
  if (!v.colors || typeof v.colors !== "object") return false;
  return (Object.keys(RAMPS) as ColorChannel[]).every((c) => Number.isInteger(v.colors[c]) && v.colors[c] >= 0 && v.colors[c] < RAMPS[c].length);
}

export const state: LocalState = load();

export function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable (private mode) - keep in memory */
  }
}

export function reviewList(lang: LearningLang): ReviewItem[] {
  return state.review[lang] ?? [];
}
