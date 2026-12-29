import {
  detectNativeLang, isReviewItem, migrateReview, type ReviewLogEntry, isAgeGroup, isCefr, isLearningLang, isNativeLang, RAMPS, type AgeGroup, type AvatarConfig, type Cefr, type ColorChannel, type LearningLang, type NativeLang, type OfflineBattleEntry, type ReviewItem,
} from "@lingo/shared";

/** Locally persisted player state (settings + offline progress). */
export interface LocalState {
  native: NativeLang;
  learning: LearningLang | null;
  /** CEFR band per learning language, set by the placement quiz. */
  bands: Partial<Record<LearningLang, Cefr>>;
  review: Partial<Record<LearningLang, ReviewItem[]>>;
  /** Guest account issued by the server (online play). */
  account: { userId: string; token: string; name: string; /** signed in with Google or an email link (12/29) */ linked?: boolean } | null;
  settings: ClientSettings;
  /** The player's look (made on the avatar page); null until made. */
  avatar: AvatarConfig | null;
  /** Age group from the age check on the title page (design doc §1.1); only the group is kept. */
  ageGroup?: AgeGroup;
  /** When it was answered (it cannot be re-answered on this device within a day). */
  ageSetAt?: number;
  /** Adventure progress: best stars per stage id per learning language (kept on this device for now). */
  adventure?: Partial<Record<LearningLang, Record<string, number>>>;
  /** Words answered correctly at least once, per learning language (the "words learned" count). */
  learned?: Partial<Record<LearningLang, string[]>>;
  /** Stage ids (tier included) whose practice was finished, per learning language (PracticeScene). */
  practiced?: Partial<Record<LearningLang, string[]>>;
  /** Every graded answer (newest SRS.logCap), sent to the server with the review list. */
  reviewLog?: Partial<Record<LearningLang, ReviewLogEntry[]>>;
  /** Review sync with the server: its time at the last sync, records not sent yet (count from the end), this device's time of the last push. */
  reviewSync?: Partial<Record<LearningLang, { since: number; unsentLog: number; pushedAt?: number }>>;
  /** 老墨水's review reminder: the day (local day number) it was last shown, and the next line to use. */
  nudge?: { day: number; line: number };
  /** Offline adventure battles not yet sent to the friends' weekly board (sent when next online). */
  pendingWeekly?: OfflineBattleEntry[];
  /** The chapter lobby the player is in (design doc §24; "ch1" when unset). */
  lobby?: string;
  /** The first-run intro (老墨水 takes the new 字行者 to the first monster) was shown (play review 2026-12-04). */
  introDone?: boolean;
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
  /** The town is the home screen (lobby); off = the button menu (小黑 2026-11-28: town lobby, menu one tap away). */
  townLobby: boolean;
  /** Adventure battles: dodge prompt (QTE) when a monster attacks; off = every attack does half damage (accessibility). */
  qte: boolean;
  /** Scene light: follow the real time of day (default) or always daylight (art/timeLight.ts). */
  lighting: "real" | "day";
  /** Hero in town / house: the previous style-A walk ("classic", default) or the D sheet ("d"). */
  heroWalk: "classic" | "d";
}

const prefersReducedMotion = (): boolean => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };
const DEFAULT_SETTINGS: ClientSettings = { sound: true, volume: 0.8, chatFreeText: true, showReading: true, music: true, musicVolume: 0.5, listening: true, charStyle: "a", reduceMotion: prefersReducedMotion(), timeScale: 1, townLobby: true, qte: true, lighting: "real", heroWalk: "classic" };

/** Whether decorative motion (shake, blinking, drifting) may play (accessibility setting). */
export const motionOK = (): boolean => !state.settings.reduceMotion;

/**
 * `?profile=name` keeps a separate local profile (and guest account) per tab,
 * so two tabs on one machine can play each other during development.
 */
const PROFILE = new URLSearchParams(location.search).get("profile")?.replace(/[^\w-]/g, "").slice(0, 20) ?? "";
const KEY = PROFILE ? `wordmoor.state.v1.${PROFILE}` : "wordmoor.state.v1";

function defaults(): LocalState {
  return { native: detectNativeLang(navigator.languages?.length ? navigator.languages : navigator.language), learning: null, bands: {}, review: {}, account: null, settings: { ...DEFAULT_SETTINGS }, avatar: null };
}

/**
 * Save format version (2026-11-28). v1 had no version field; v2 adds it (same fields). Bump it and add a step to
 * migrate() when a field changes shape.
 */
export const SAVE_VERSION = 2;
const BACKUP = `${KEY}.bak`;
const BROKEN = `${KEY}.broken`;
/** Set when the main save could not be read and the backup (or a fresh start) was used; the menu says so once. */
export let saveRecovered: "backup" | "reset" | null = null;
export const clearSaveNotice = (): void => { saveRecovered = null; };

function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  const v = typeof raw.v === "number" ? raw.v : 1;
  // v1 -> v2: nothing to convert, only the version field is new
  if (v < 2) raw.v = 2;
  return raw;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

/** Parse and repair a stored state; null when it is not usable at all. Bad parts are dropped, the rest is kept. */
function parse(raw: string | null): LocalState | null {
  if (!raw) return null;
  let obj: unknown;
  try { obj = JSON.parse(raw); } catch { return null; }
  if (!isObj(obj)) return null;
  const s = { ...defaults(), ...migrate(obj) } as LocalState;
  s.settings = { ...DEFAULT_SETTINGS, ...(isObj(s.settings) ? s.settings : {}) };
  if (![1, 1.5, 2].includes(s.settings.timeScale)) s.settings.timeScale = 1;
  if (!isNativeLang(s.native)) s.native = defaults().native;
  if (s.learning !== null && !isLearningLang(s.learning)) s.learning = null;
  if (!isObj(s.bands)) s.bands = {};
  for (const [k, v] of Object.entries(s.bands)) if (!isLearningLang(k) || !isCefr(v)) delete s.bands[k as LearningLang];
  if (!validAvatar(s.avatar)) s.avatar = null;
  if (s.ageGroup !== undefined && !isAgeGroup(s.ageGroup)) delete s.ageGroup;
  // review lists: keep only well-formed items
  if (!isObj(s.review)) s.review = {};
  for (const [k, list] of Object.entries(s.review)) {
    if (!isLearningLang(k) || !Array.isArray(list)) { delete s.review[k as LearningLang]; continue; }
    s.review[k as LearningLang] = list.filter(isReviewItem);
  }
  // FSRS (spec 12/26): old Leitner items and learned words without a card become cards due over the next 14 days
  for (const lang of new Set([...Object.keys(s.review), ...Object.keys(isObj(s.learned) ? s.learned : {})])) {
    if (!isLearningLang(lang)) continue;
    const learned = Array.isArray(s.learned?.[lang]) ? s.learned![lang]! : [];
    s.review[lang] = migrateReview(s.review[lang] ?? [], learned, Date.now());
  }
  if (s.reviewLog !== undefined && !isObj(s.reviewLog)) delete s.reviewLog;
  if (s.reviewSync !== undefined && !isObj(s.reviewSync)) delete s.reviewSync;
  if (s.nudge !== undefined && !(isObj(s.nudge) && Number.isFinite(s.nudge.day) && Number.isFinite(s.nudge.line))) delete s.nudge;
  if (s.introDone !== undefined && typeof s.introDone !== "boolean") delete s.introDone;
  if (s.lobby !== undefined && (typeof s.lobby !== "string" || !/^ch\d+$/.test(s.lobby))) delete s.lobby;
  // adventure stars: 1-3 per stage / boss id
  if (s.adventure !== undefined) {
    if (!isObj(s.adventure)) delete s.adventure;
    else for (const [k, m] of Object.entries(s.adventure)) {
      if (!isLearningLang(k) || !isObj(m)) { delete s.adventure[k as LearningLang]; continue; }
      for (const [id, n] of Object.entries(m)) if (!(Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 3)) delete (m as Record<string, unknown>)[id];
    }
  }
  if (s.learned !== undefined) {
    if (!isObj(s.learned)) delete s.learned;
    else for (const [k, list] of Object.entries(s.learned)) if (!isLearningLang(k) || !Array.isArray(list)) delete s.learned[k as LearningLang];
      else s.learned[k as LearningLang] = list.filter((x) => typeof x === "string");
  }
  if (s.pendingWeekly !== undefined) {
    s.pendingWeekly = Array.isArray(s.pendingWeekly) ? s.pendingWeekly.filter((e) => isObj(e) && Number.isFinite(e.at) && Number.isFinite(e.correct) && Number.isFinite(e.rounds)) : undefined;
    if (!s.pendingWeekly) delete s.pendingWeekly;
  }
  if (s.account !== null && !(isObj(s.account) && typeof s.account.userId === "string" && typeof s.account.token === "string")) s.account = null;
  return s;
}

/** After the account is deleted: forget this device's save (and its backups) entirely. */
export function wipeLocalSave(): void {
  for (const k of [KEY, BACKUP, BROKEN]) try { localStorage.removeItem(k); } catch { /* storage off */ }
}

/** Main save, else the backup copy (kept by save()), else a fresh start; an unreadable save is set aside, not lost. */
function load(): LocalState {
  try {
    const raw = localStorage.getItem(KEY);
    const main = parse(raw);
    if (main) return main;
    if (!raw) return parse(localStorage.getItem(BACKUP)) ?? defaults();
    try { localStorage.setItem(BROKEN, raw); } catch { /* full: nothing more to do */ }
    const backup = parse(localStorage.getItem(BACKUP));
    saveRecovered = backup ? "backup" : "reset";
    return backup ?? defaults();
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
    // the previous good save becomes the backup, then the new one is written (a torn write leaves one usable copy)
    const prev = localStorage.getItem(KEY);
    if (prev && parse(prev)) localStorage.setItem(BACKUP, prev);
    localStorage.setItem(KEY, JSON.stringify({ ...state, v: SAVE_VERSION }));
  } catch {
    /* storage unavailable (private mode) - keep in memory */
  }
}

export function reviewList(lang: LearningLang): ReviewItem[] {
  return state.review[lang] ?? [];
}

/** Remember words answered correctly (for the "words learned" count). */
export function recordLearned(lang: LearningLang, ids: readonly string[]): void {
  if (!ids.length) return;
  state.learned ??= {};
  const set = new Set(state.learned[lang] ?? []);
  for (const id of ids) set.add(id);
  state.learned[lang] = [...set];
}

export const learnedCount = (lang: LearningLang): number => state.learned?.[lang]?.length ?? 0;

