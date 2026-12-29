import { t } from "../i18n";
import { save, state } from "../state";
import { ensureAccount } from "./api";
import { serverHttpUrl } from "./config";
import { notice, wakeServer } from "./wake";

/**
 * Sign-in (12/29): Google or an email link through Supabase Auth, talking to its REST endpoints directly (no SDK).
 * Both come back to this page with the session in the URL fragment (#access_token=…); finishLoginFromUrl() hands
 * the access token to our server once, which either finds the account it belongs to (a returning player on a new
 * device) or attaches the login to this device's guest account. Supabase's own session is not kept: the game keeps
 * using its own token, so nothing else changes. Players under 13 never sign in (they play offline, design doc §16.1).
 */
const SUPA_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, "");
const SUPA_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const loginAvailable = (): boolean => !!(SUPA_URL && SUPA_KEY) && state.ageGroup !== "child";
export const isSignedIn = (): boolean => !!state.account?.linked;

const backHere = (): string => `${location.origin}${location.pathname}`;

export function startGoogleLogin(): void {
  if (!loginAvailable()) return;
  location.assign(`${SUPA_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(backHere())}`);
}

export const validEmail = (s: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()) && s.length <= 254;

/** Ask Supabase to email a sign-in link (it creates the login on first use). */
export async function sendEmailLink(email: string): Promise<"sent" | "bad-email" | "failed"> {
  if (!loginAvailable()) return "failed";
  if (!validEmail(email)) return "bad-email";
  try {
    const res = await fetch(`${SUPA_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(backHere())}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPA_KEY!, authorization: `Bearer ${SUPA_KEY}` },
      body: JSON.stringify({ email: email.trim(), create_user: true }),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

async function post(path: string, body: object, bearer?: string): Promise<{ status: number; json: Record<string, unknown> }> {
  await wakeServer();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const res = await fetch(`${serverHttpUrl()}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  let json: Record<string, unknown> = {};
  try { json = (await res.json()) as Record<string, unknown>; } catch { /* empty */ }
  return { status: res.status, json };
}

export type LoginOutcome = "linked" | "switched" | "taken" | "failed";

/** Turn a Supabase access token into our account: log into the account it belongs to, or attach it to this guest. */
export async function useAccessToken(accessToken: string): Promise<LoginOutcome> {
  try {
    const login = await post("/api/account/login", { accessToken });
    if (login.status === 200 && typeof login.json.userId === "string" && typeof login.json.token === "string") {
      const same = state.account?.userId === login.json.userId;
      state.account = { userId: login.json.userId, token: login.json.token, name: String(login.json.name ?? ""), linked: true };
      save();
      return same ? "linked" : "switched";
    }
    if (login.status !== 404) return "failed";
    // a login nobody has yet: attach it to this device's guest (made now if there is none)
    const acct = await ensureAccount(state.native);
    const link = await post("/api/account/link", { accessToken }, acct.token);
    if (link.status === 409) return "taken";
    if (link.status !== 200) return "failed";
    state.account = { ...acct, linked: true };
    save();
    return "linked";
  } catch {
    return "failed";
  }
}

/** On page load: finish a sign-in that came back in the URL fragment. Resolves to the outcome, or null if none. */
export async function finishLoginFromUrl(): Promise<LoginOutcome | null> {
  const hash = location.hash.startsWith("#") ? location.hash.slice(1) : "";
  if (!hash.includes("access_token=") && !hash.includes("error_description=")) return null;
  const p = new URLSearchParams(hash);
  // the token must not stay in the address bar or the history
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  const token = p.get("access_token");
  if (!token || state.ageGroup === "child") { notice(t("login.failed")); return "failed"; }
  const outcome = await useAccessToken(token);
  notice(t(outcome === "linked" ? "login.done" : outcome === "switched" ? "login.switched" : outcome === "taken" ? "login.taken" : "login.failed"), 6000);
  return outcome;
}
