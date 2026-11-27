import { DAILY_GOALS, type DailyGoalsState, type GuestResponse, type LearningLang, type NativeLang, type ProfileResponse, type Cefr } from "@lingo/shared";
import { save, state } from "../state";
import { serverHttpUrl } from "./config";

async function req<T>(path: string, init: RequestInit = {}, timeoutMs = 5000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (state.account) headers.authorization = `Bearer ${state.account.token}`;
    const res = await fetch(`${serverHttpUrl()}${path}`, { ...init, headers, signal: ctrl.signal });
    if (!res.ok) throw new Error(`${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Get (or create) this device's guest account. */
export async function ensureAccount(native: NativeLang): Promise<NonNullable<typeof state.account>> {
  if (state.account) {
    try {
      await req<ProfileResponse>("/api/me");
      return state.account;
    } catch (e) {
      if (!(e instanceof Error && e.message === "401")) throw e;
      state.account = null; // server forgot us (e.g. dev data wiped): make a new guest
    }
  }
  const g = await req<GuestResponse>("/api/guest", { method: "POST", body: JSON.stringify({ native }) });
  state.account = { userId: g.userId, token: g.token, name: g.name };
  save();
  return state.account;
}

export async function fetchProfile(): Promise<ProfileResponse | null> {
  if (!state.account) return null;
  try {
    return await req<ProfileResponse>("/api/me", {}, 2500);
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
import type { FurnitureItem, HouseState, HouseTier } from "@lingo/shared";

export interface ShopResponse { day: string; items: FurnitureItem[]; houses: HouseTier[]; sellBackRate: number }
export interface HouseMutation { coins: number; house: HouseState; refund?: number; error?: string }
export interface HouseView { userId: string; name: string; house: HouseState; likes: number; level: number }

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
  try {
    const res = await fetch(`${serverHttpUrl()}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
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

// ---- rankings & settings ------------------------------------------------
export interface LeaderboardResponse { lang: string; season: number; daysLeft: number; rows: { userId: string; name: string; rating: number }[] }

export async function fetchLeaderboard(lang: LearningLang): Promise<LeaderboardResponse | null> {
  try { return await req<LeaderboardResponse>(`/api/leaderboard/${lang}`, {}, 3000); } catch { return null; }
}

export async function saveServerSettings(s: { chatFreeText: boolean }): Promise<void> {
  if (!state.account) return;
  await post("/api/settings", s);
}

export async function likeHouse(userId: string): Promise<{ likes?: number; error?: string }> {
  return post<{ likes?: number }>(`/api/house/${encodeURIComponent(userId)}/like`, {});
}
