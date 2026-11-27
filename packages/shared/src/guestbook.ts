/**
 * House message board ("留言板", design doc §7.3 / §8 / §16): visitors leave short notes in the owner's house.
 * Everyone may leave a preset phrase or an emote; free text only between friends (design doc §18 F), through
 * the chat filter. Who may visit (and so write) is the owner's choice; teens default to friends only (§16.2).
 */
import { EMOTES, PRESET_PHRASES, validateChatText, type ChatRejectReason, type Emote, type PresetPhrase } from "./chat.js";

export const GUESTBOOK = {
  /** Notes kept per house (oldest dropped). */
  maxNotes: 30,
  /** Notes one visitor may leave in one house per UTC day. */
  perVisitorPerDay: 3,
} as const;

export const HOUSE_VISITS = ["everyone", "friends", "nobody"] as const;
export type HouseVisits = (typeof HOUSE_VISITS)[number];

export interface GuestNote {
  id: string;
  fromId: string;
  fromName: string;
  at: number;
  phrase?: PresetPhrase;
  emote?: Emote;
  text?: string;
}

export type NoteSend = { kind: "phrase"; phrase: string } | { kind: "emote"; emote: string } | { kind: "text"; text: string };

/** Can `visitor` see (and write in) the house? Owners always can. */
export function canVisit(visits: HouseVisits, isOwner: boolean, isFriend: boolean): boolean {
  if (isOwner) return true;
  return visits === "everyone" || (visits === "friends" && isFriend);
}

/**
 * Check a note before it is stored. Returns the parts to keep, or why it is refused.
 * Free text: friends only, same length / link / contact rules as town chat (the server then runs the word filter).
 */
export function checkNote(m: NoteSend, isFriend: boolean): { phrase?: PresetPhrase; emote?: Emote; text?: string } | { error: ChatRejectReason | "bad-note" | "friends-only" } {
  if (!m || typeof m !== "object") return { error: "bad-note" };
  if (m.kind === "phrase" && (PRESET_PHRASES as readonly string[]).includes(m.phrase)) return { phrase: m.phrase as PresetPhrase };
  if (m.kind === "emote" && (EMOTES as readonly string[]).includes(m.emote)) return { emote: m.emote as Emote };
  if (m.kind === "text" && typeof m.text === "string") {
    if (!isFriend) return { error: "friends-only" };
    const reason = validateChatText(m.text);
    return reason ? { error: reason } : { text: m.text.trim() };
  }
  return { error: "bad-note" };
}

/** Add a note (newest first, capped). */
export function addNote(book: readonly GuestNote[], note: GuestNote): GuestNote[] {
  return [note, ...book].slice(0, GUESTBOOK.maxNotes);
}

/** How many notes this visitor left today (UTC day of `now`). */
export function notesToday(book: readonly GuestNote[], fromId: string, now: number): number {
  const day = new Date(now).toISOString().slice(0, 10);
  return book.filter((n) => n.fromId === fromId && new Date(n.at).toISOString().slice(0, 10) === day).length;
}
