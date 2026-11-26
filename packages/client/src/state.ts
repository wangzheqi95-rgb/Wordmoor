import {
  detectNativeLang, isCefr, isLearningLang, isNativeLang, type Cefr, type LearningLang, type NativeLang, type ReviewItem,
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
}

export interface ClientSettings {
  sound: boolean;
  volume: number;
  /** Show other players' free-text chat bubbles in town. */
  chatFreeText: boolean;
  /** Show kana/pinyin readings under prompt words. */
  showReading: boolean;
}

const DEFAULT_SETTINGS: ClientSettings = { sound: true, volume: 0.8, chatFreeText: true, showReading: true };

/**
 * `?profile=name` keeps a separate local profile (and guest account) per tab,
 * so two tabs on one machine can play each other during development.
 */
const PROFILE = new URLSearchParams(location.search).get("profile")?.replace(/[^\w-]/g, "").slice(0, 20) ?? "";
const KEY = PROFILE ? `wordmoor.state.v1.${PROFILE}` : "wordmoor.state.v1";

function defaults(): LocalState {
  return { native: detectNativeLang(navigator.language), learning: null, bands: {}, review: {}, account: null, settings: { ...DEFAULT_SETTINGS } };
}

function load(): LocalState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const s = { ...defaults(), ...JSON.parse(raw) } as LocalState;
    s.settings = { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) };
    if (!isNativeLang(s.native)) s.native = defaults().native;
    if (s.learning !== null && !isLearningLang(s.learning)) s.learning = null;
    for (const [k, v] of Object.entries(s.bands)) if (!isCefr(v)) delete s.bands[k as LearningLang];
    return s;
  } catch {
    return defaults();
  }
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
