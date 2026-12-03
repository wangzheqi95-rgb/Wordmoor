import { Client, type Room } from "@colyseus/sdk";
import { TOWN_MSG, type ChatSend, type ChatModeration, type FriendAction, type LearningLang, type NativeLang } from "@lingo/shared";
import { ensureAccount } from "./api";
import { serverWsUrl } from "./config";

/** Thin wrapper around the town room connection. */
export class TownClient {
  readonly client = new Client(serverWsUrl());
  room: Room | null = null;

  async join(learning: LearningLang, native: NativeLang, at?: string, pos?: { x: number; y: number; px?: number; py?: number }, lobby = "ch1"): Promise<Room> {
    const account = await ensureAccount(native);
    // one room per chapter lobby (the server filters by `lobby`)
    this.room = await this.client.joinOrCreate("town", { token: account.token, learning, native, lobby, ...(at ? { at } : {}), ...(pos ? { pos } : {}) });
    return this.room;
  }

  move(x: number, y: number, px?: number, py?: number): void { this.room?.send(TOWN_MSG.move, px === undefined ? { x, y } : { x, y, px: Math.round(px * 10) / 10, py: Math.round((py ?? 0) * 10) / 10 }); }
  chat(m: ChatSend): void { this.room?.send(TOWN_MSG.chat, m); }
  moderate(m: ChatModeration): void { this.room?.send(TOWN_MSG.moderation, m); }
  friend(m: FriendAction): void { this.room?.send(TOWN_MSG.friend, m); }
  invite(userId: string): void { this.room?.send(TOWN_MSG.invite, { userId }); }
  answerInvite(fromId: string, accept: boolean): void { this.room?.send(TOWN_MSG.inviteAnswer, { fromId, accept }); }
  leave(): void { void this.room?.leave(); this.room = null; }
}

/** Shown on an emote bubble (placeholder glyphs until pixel icons exist). */
export const EMOTE_GLYPHS: Record<string, string> = {
  wave: "o/", smile: "^_^", laugh: "XD", cheer: "\\o/", think: "?..", sad: "T_T", heart: "♥", sleep: "Zzz",
};
