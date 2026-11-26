/**
 * Town chat protocol (implemented in a later milestone; defined now so the
 * server and client agree). Speech bubbles above characters, visible only to
 * nearby players. All checks below run on the SERVER; the client may run them
 * too for instant feedback but is never trusted.
 */
import type { NativeLang } from "./types.js";

export const CHAT = {
  maxChars: 40,
  /** Token bucket: burst of 3 messages, refilling one every 3 s. */
  bucketSize: 3,
  refillMs: 3000,
  /** Radius (in 16px tiles) within which bubbles are delivered. */
  nearbyRadiusTiles: 12,
  bubbleMs: 6000,
  /** Reports from distinct players within 24h that auto-mute for moderator review. */
  autoMuteReports: 3,
};

/** Emotes are language-neutral ids; the client renders a pixel icon. */
export const EMOTES = ["wave", "smile", "laugh", "cheer", "think", "sad", "heart", "sleep"] as const;
export type Emote = (typeof EMOTES)[number];

/**
 * Preset phrases are i18n keys: the SENDER sends the id, every VIEWER sees it in
 * their own UI language (so players with different languages can talk).
 */
export const PRESET_PHRASES = ["hello", "goodGame", "thanks", "rematch", "goodLuck", "bye", "wellPlayed", "oops"] as const;
export type PresetPhrase = (typeof PRESET_PHRASES)[number];

/** Client -> server */
export type ChatSend =
  | { kind: "text"; text: string }
  | { kind: "emote"; emote: Emote }
  | { kind: "preset"; phrase: PresetPhrase };

/** Server -> nearby clients */
export interface ChatBubble {
  id: string;
  fromUserId: string;
  fromName: string;
  at: number;
  /** Already filtered text (masked). Absent for emote/preset. */
  text?: string;
  emote?: Emote;
  phrase?: PresetPhrase;
  /** Sender's UI language, for an optional "translate" button later. */
  lang: NativeLang;
}

/** Client -> server moderation actions */
export type ChatModeration =
  | { kind: "report"; bubbleId: string; reason: "spam" | "abuse" | "personal-info" | "other" }
  | { kind: "block"; userId: string }
  | { kind: "unblock"; userId: string };

/** Per-user chat settings (stored server-side). */
export interface ChatSettings {
  /** Hide all free-text bubbles (emotes/presets still shown). */
  freeTextEnabled: boolean;
  blocked: string[];
}

export type ChatRejectReason = "empty" | "too-long" | "url" | "rate-limited" | "muted";

const URL_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|tw|cn|jp|es|me|ly|co|app|xyz)\b|@[a-z0-9_]{3,})/i;

export function containsUrl(text: string): boolean {
  // Also catch "dot com" style obfuscation by removing spaces around dots.
  return URL_RE.test(text) || URL_RE.test(text.replace(/\s*[.。．]\s*/g, "."));
}

export function validateChatText(text: string): ChatRejectReason | null {
  const t = text.trim();
  if (!t) return "empty";
  if ([...t].length > CHAT.maxChars) return "too-long";
  if (containsUrl(t)) return "url";
  return null;
}

/**
 * Multilingual profanity filter. The word list here is a tiny placeholder;
 * production must load a maintained, reviewed list per language from config.
 * Matching normalises width/case and ignores separators inside words.
 */
export class ProfanityFilter {
  private patterns: RegExp[];
  constructor(words: readonly string[]) {
    this.patterns = words.filter(Boolean).map((w) => {
      const chars = [...normalise(w)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      return new RegExp(chars.join("[\\s._\\-*]*"), "giu");
    });
  }
  clean(text: string): { text: string; flagged: boolean } {
    let out = normalise(text);
    let flagged = false;
    for (const p of this.patterns) {
      out = out.replace(p, (m) => {
        flagged = true;
        return "*".repeat([...m].length);
      });
    }
    return { text: flagged ? out : text, flagged };
  }
}

function normalise(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

/** Token-bucket rate limiter (pure; caller stores the state per user). */
export interface Bucket {
  tokens: number;
  updatedAt: number;
}

export function takeToken(b: Bucket | undefined, now: number): { ok: boolean; bucket: Bucket } {
  const cur = b ?? { tokens: CHAT.bucketSize, updatedAt: now };
  const refilled = Math.min(CHAT.bucketSize, cur.tokens + (now - cur.updatedAt) / CHAT.refillMs);
  if (refilled < 1) return { ok: false, bucket: { tokens: refilled, updatedAt: now } };
  return { ok: true, bucket: { tokens: refilled - 1, updatedAt: now } };
}

/** Squared-distance check for "nearby" delivery (tile coordinates). */
export function isNearby(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy <= CHAT.nearbyRadiusTiles * CHAT.nearbyRadiusTiles;
}
