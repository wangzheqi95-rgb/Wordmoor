import { t } from "../i18n";
import { serverHttpUrl } from "./config";

/**
 * Free hosting (Render free tier, 12/29) puts the game server to sleep after ~15 minutes without traffic;
 * the first request after that takes about a minute while it starts again. wakeServer() pings /api/health
 * until it answers, showing a "waking the server" banner while it waits, so the first API call or room
 * join doesn't time out and drop the player into offline mode. Every API request waits on it.
 */
const WAKE_LIMIT_MS = 100_000;
const PING_TIMEOUT_MS = 4_000;
const PING_GAP_MS = 2_500;

const SLEEPY = import.meta.env.VITE_SERVER_SLEEPS === "1";

let pending: Promise<boolean> | null = null;
let awakeAt = 0;

async function ping(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PING_TIMEOUT_MS);
  try {
    const res = await fetch(`${serverHttpUrl()}/api/health`, { signal: ctrl.signal, cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let banner: HTMLDivElement | null = null;
function showBanner(text: string | null): void {
  if (typeof document === "undefined") return;
  if (!text) { banner?.remove(); banner = null; return; }
  if (!banner) {
    banner = document.createElement("div");
    banner.setAttribute("role", "status");
    banner.dataset.test = "wake-banner";
    Object.assign(banner.style, {
      position: "fixed", top: "12px", left: "50%", transform: "translateX(-50%)", zIndex: "50",
      background: "#2F2718", color: "#EFE6C8", border: "3px solid #8A6A3A", padding: "8px 16px",
      font: "16px/1.4 inherit", fontFamily: "inherit", borderRadius: "2px", pointerEvents: "none", maxWidth: "90vw", textAlign: "center",
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.appendChild(banner);
  }
  banner.textContent = text;
}

/**
 * Resolve true once the server answers (at most ~100 s). A recent success answers at once, unless `fresh`
 * (after a lost connection: the server may have just gone away).
 */
export function wakeServer(fresh = false): Promise<boolean> {
  // only a host that sleeps needs this (set VITE_SERVER_SLEEPS=1 in that build); local and paid hosts answer at once,
  // and a device with no network at all should fall back to offline play straight away
  if (!SLEEPY || (typeof navigator !== "undefined" && navigator.onLine === false)) return Promise.resolve(true);
  if (fresh) awakeAt = 0;
  if (Date.now() - awakeAt < 60_000) return Promise.resolve(true);
  if (pending) return pending;
  pending = (async () => {
    const start = Date.now();
    let shown = false;
    for (;;) {
      if (await ping()) {
        awakeAt = Date.now();
        if (shown) showBanner(null);
        return true;
      }
      if (!shown) { shown = true; showBanner(t("net.waking")); }
      if (Date.now() - start > WAKE_LIMIT_MS) {
        showBanner(t("net.wakeFailed"));
        setTimeout(() => showBanner(null), 4_000);
        return false;
      }
      await new Promise((r) => setTimeout(r, PING_GAP_MS));
    }
  })().finally(() => { pending = null; });
  return pending;
}

/** Note a successful request, so later calls skip the health ping for a while. */
export function markAwake(): void { awakeAt = Date.now(); }

/** A short message in the same top banner (e.g. the result of signing in, which happens before any scene asks). */
export function notice(text: string, ms = 5000): void {
  showBanner(text);
  setTimeout(() => { if (banner?.textContent === text) showBanner(null); }, ms);
}
