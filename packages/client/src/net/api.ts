import { DAILY_GOALS, OFFLINE_WEEKLY, type DailyGoalsState, type GuestResponse, type LearningLang, type NativeLang, type ProfileResponse, type Cefr, type ReviewItem, type ReviewLogEntry } from "@lingo/shared";
import { save, state } from "../state";
import { serverHttpUrl } from "./config";
import { markAwake, wakeServer } from "./wake";

async function req<T>(path: string, init: RequestInit = {}, timeoutMs = 5000): Promise<T> {
  await wakeServer();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (state.account) headers.authorization = `Bearer ${state.account.token}`;
    const res = await fetch(`${serverHttpUrl()}${path}`, { ...init, headers, signal: ctrl.signal });
    markAwake();
    if (!res.ok) throw new Error(`${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Get (or create) this device's guest account. */
/** Thrown by ensureAccount for under-13s: they play offline until a parent agrees (design doc §16.1). */
export const CHILD_OFFLINE = "child-offline";
export const isChildOffline = (): boolean => state.ageGroup === "child";

export async function ensureAccount(native: NativeLang): Promise<NonNullable<typeof state.account>> {
  if (isChildOffline()) throw new Error(CHILD_OFFLINE);
  if (state.account) {
    try {
      await req<ProfileResponse>("/api/me");
      return state.account;
    } catch (e) {
      if (!(e instanceof Error && e.message === "401")) throw e;
      state.account = null; // server forgot us (e.g. dev data wiped): make a new guest
    }
  }
  const g = await req<GuestResponse>("/api/guest", { method: "POST", body: JSON.stringify({ native, ...(state.ageGroup ? { ageGroup: state.ageGroup } : {}) }) });
  state.account = { userId: g.userId, token: g.token, name: g.name };
  save();
  // the placement quiz runs before the account exists: hand the server its levels now (they open fog tiers, 12/27)
  for (const [lang, band] of Object.entries(state.bands ?? {}) as [LearningLang, Cefr][]) if (band) await sendPlacement(lang, band);
  return state.account;
}

export async function fetchProfile(): Promise<ProfileResponse | null> {
  if (!state.account) return null;
  try {
    const p = await req<ProfileResponse>("/api/me", {}, 2500);
    // signed in on another device since: remember it here too (the title screen shows it)
    if (state.account && p.linked !== undefined && !!state.account.linked !== p.linked) { state.account.linked = p.linked; save(); }
    return p;
  } catch {
    return null;
  }
}

export async function sendPlacement(learning: LearningLang, band: Cefr): Promise<void> {
  if (!state.account) return;
  try {
    await req("/api/placement", { method: "POST", body: JSON.stringify({ learning, band }) });
  } catch {
    /* best effort; the band is also sent when queueing */
  }
}

// ---- shop & house -------------------------------------------------------
import type { FurnitureItem, GuestNote, HouseState, HouseTier, HouseVisits, NoteSend } from "@lingo/shared";

export interface ShopResponse { day: string; items: FurnitureItem[]; houses: HouseTier[]; sellBackRate: number }
export interface HouseMutation { coins: number; house: HouseState; refund?: number; error?: string }
export interface HouseView {
  userId: string; name: string; house: HouseState; likes: number; level: number;
  /** Message board (newest first); whether the viewer is the owner's friend; the owner's visit setting (owner only). */
  notes?: GuestNote[]; friend?: boolean; visits?: HouseVisits;
}

export async function fetchShop(): Promise<ShopResponse | null> {
  try { return await req<ShopResponse>("/api/shop", {}, 3000); } catch { return null; }
}

async function mutate(path: string, body: object): Promise<HouseMutation> {
  try {
    return await req<HouseMutation>(path, { method: "POST", body: JSON.stringify(body) });
  } catch (e) {
    return { coins: 0, house: { tier: "hut", items: [] }, error: e instanceof Error ? e.message : "error" };
  }
}

/** POST helper that surfaces the server's error code (req() throws on non-2xx). */
async function post<T>(path: string, body: object): Promise<T & { error?: string }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (state.account) headers.authorization = `Bearer ${state.account.token}`;
  await wakeServer();
  try {
    const res = await fetch(`${serverHttpUrl()}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    markAwake();
    return (await res.json()) as T & { error?: string };
  } catch {
    return { error: "offline" } as T & { error?: string };
  }
}

/** Daily goals (design doc §6.5): reviewing happens offline, so the client reports it; claims pay coins. */
export const goalsApi = {
  reportReview: (n: number) => post<{ goals?: DailyGoalsState }>("/api/goals/progress", { kind: "review", n: Math.min(DAILY_GOALS.maxReviewReport, Math.max(1, Math.floor(n))) }),
  claim: (index: number) => post<{ coins?: number; earned?: number; streak?: number; goals?: DailyGoalsState }>("/api/goals/claim", { index }),
};

/** Adventure clears: best stars kept on the server, one-time first-clear coins. */
/** Spaced repetition: send changed cards and answer records, get the cards changed on the server since `since`. */
export const reviewApi = {
  sync: (lang: LearningLang, since: number, items: readonly ReviewItem[], log: readonly ReviewLogEntry[]) =>
    post<{ items?: ReviewItem[]; now?: number }>("/api/review/sync", { lang, since, items, log }),
};

export const adventureApi = {
  clear: (id: string, lang: LearningLang, stars: number, fast = 0) => post<{ earned?: number; fastCoins?: number; coins?: number; stars?: Record<string, number>; item?: string }>("/api/adventure/clear", { id, lang, stars, fast }),
};

export const shopApi = {
  buy: (itemId: string) => post<HouseMutation>("/api/shop/buy", { itemId }),
  sell: (uid: string) => post<HouseMutation>("/api/shop/sell", { uid }),
  upgrade: (tier: string) => post<HouseMutation>("/api/house/upgrade", { tier }),
  place: (uid: string, at: { x: number; y: number } | null) => post<HouseMutation>("/api/house/place", { uid, at }),
};
void mutate;

export async function fetchHouse(userId: string): Promise<HouseView | null> {
  try { return await req<HouseView>(`/api/house/${encodeURIComponent(userId)}`, {}, 3000); } catch { return null; }
}

/** Like fetchHouse, but tells a closed house ("private") apart from being offline (null). */
export async function visitHouse(userId: string): Promise<HouseView | "private" | null> {
  try {
    const headers: Record<string, string> = {};
    if (state.account) headers.authorization = `Bearer ${state.account.token}`;
    const r = await fetch(`${serverHttpUrl()}/api/house/${encodeURIComponent(userId)}`, { headers });
    if (r.status === 403) return "private";
    return r.ok ? ((await r.json()) as HouseView) : null;
  } catch { return null; }
}

/** House message board. */
export const noteApi = {
  send: (userId: string, m: NoteSend) => post<{ note?: GuestNote }>(`/api/house/${encodeURIComponent(userId)}/note`, m),
  remove: (id: string) => post<{ notes?: GuestNote[] }>("/api/house/note/delete", { id }),
};

// ---- rankings & settings ------------------------------------------------
export interface LeaderboardResponse { lang: string; season: number; daysLeft: number; rows: { userId: string; name: string; rating: number }[] }

export async function fetchLeaderboard(lang: LearningLang): Promise<LeaderboardResponse | null> {
  try { return await req<LeaderboardResponse>(`/api/leaderboard/${lang}`, {}, 3000); } catch { return null; }
}

export async function saveServerSettings(s: { chatFreeText?: boolean; houseVisits?: HouseVisits }): Promise<void> {
  if (!state.account) return;
  await post("/api/settings", s);
}

export async function likeHouse(userId: string): Promise<{ likes?: number; error?: string }> {
  return post<{ likes?: number }>(`/api/house/${encodeURIComponent(userId)}/like`, {});
}

/** Friends' weekly board and the daily gift (shared/friends.ts). */
export const friendsApi = {
  async weekly(): Promise<import("@lingo/shared").FriendWeeklyResponse | null> {
    if (!state.account) return null;
    try { return await req("/api/friends/weekly", {}, 4000); } catch { return null; }
  },
  gift: (to: string) => post<{ ok?: boolean; coins?: number }>("/api/friends/gift", { to }),
};

/** Queue a finished offline adventure battle for the friends' weekly board (kept on the device until sent). */
export function queueOfflineBattle(correct: number, rounds: number): void {
  state.pendingWeekly = [...(state.pendingWeekly ?? []), { at: Date.now(), correct, rounds }].slice(-OFFLINE_WEEKLY.maxEntries);
  save();
}

/** Send queued offline battles when signed in; the queue is cleared once the server has them. */
let flushing: Promise<void> | null = null;
export function flushOfflineBattles(): Promise<void> {
  // one send at a time (the menu and the friends board may both ask), so nothing is counted twice
  flushing ??= (async () => {
    const q = state.pendingWeekly ?? [];
    if (!state.account || isChildOffline() || q.length === 0) return;
    const r = await post<{ battles?: number }>("/api/friends/offline", { entries: q });
    if (r.error) return;
    state.pendingWeekly = (state.pendingWeekly ?? []).filter((e) => !q.includes(e));
    save();
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Delete this account and everything stored under it on the server (settings page, asked twice). */
export async function deleteAccount(): Promise<boolean> {
  try { return !!(await req<{ deleted?: boolean }>("/api/account/delete", { method: "POST", body: JSON.stringify({ confirm: "delete" }) })).deleted; } catch { return false; }
}
