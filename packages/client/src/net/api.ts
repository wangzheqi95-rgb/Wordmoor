import type { GuestResponse, LearningLang, NativeLang, ProfileResponse, Cefr } from "@lingo/shared";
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
