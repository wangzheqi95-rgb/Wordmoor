import { Room, type Client } from "colyseus";
import {
  CHAT, EMOTES, utcDayKey, isLearningLang, isNativeLang, isNearby, PRESET_PHRASES, takeToken, TOWN, TOWN_MSG,
  feetInCell, DEFAULT_LOBBY, lobbyOrDefault, lobbySpawn, lobbyWalkable, questionLevels, cefrCompatible, validateChatText, type Bucket, type ChatBubble, type ChatModeration,
  type ChatSend, type FriendAction, type InviteAnswer, type LearningLang, type NativeLang, type TownPlayer, SEAT_REPLACED_CODE,
} from "@lingo/shared";
import { randomUUID } from "node:crypto";
import { userFromToken } from "../auth.js";
import { createBattle } from "../battleFactory.js";
import { ctx } from "../context.js";
import { withUserLock } from "../locks.js";
import { countGoal } from "../goals.js";
import { loadFilter } from "../moderation/filter.js";
import type { UserRecord } from "../repo/types.js";

interface Present {
  player: TownPlayer;
  client: Client;
  room: TownRoom;
  lastStep: number;
  /** Steps the player may still take right now (refills one per TOWN.minStepMs, up to 3). */
  stepBudget?: number;
  bucket?: Bucket;
  blocked: Set<string>;
  chatFreeText: boolean;
  /** Players this client is shown (and sent moves of): within the view range, see TOWN.viewEnterCells. */
  seen: Set<string>;
}

const cellDist = (a: TownPlayer, b: TownPlayer) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** Everyone currently in any town room (for friend presence and invites across rooms). */
const online = new Map<string, Present>();
const filter = loadFilter();
const DAY = 86_400_000;
const recentBubbles = new Map<string, { from: string; text?: string; at: number }>();
const pendingInvites = new Map<string, { fromId: string; at: number }>(); // key: toId

/**
 * Shared social town: walking, nearby speech bubbles, emotes, preset phrases,
 * friends, block/report, and duel invitations. Server validates everything.
 */
export class TownRoom extends Room {
  /** Which lobby this room is (each chapter has its own; unbuilt ones fall back to chapter 1's). */
  lobby = DEFAULT_LOBBY;

  onCreate(options?: { lobby?: unknown }): void {
    this.lobby = lobbyOrDefault(options?.lobby).id;
    this.maxClients = TOWN.maxPlayersPerRoom;
    this.autoDispose = true;
    this.onMessage(TOWN_MSG.move, (c, m: { x: number; y: number; px?: number; py?: number }) => this.move(c, m));
    this.onMessage(TOWN_MSG.chat, (c, m: ChatSend) => void this.chat(c, m));
    this.onMessage(TOWN_MSG.moderation, (c, m: ChatModeration) => void this.moderate(c, m));
    this.onMessage(TOWN_MSG.friend, (c, m: FriendAction) => void this.friend(c, m));
    this.onMessage(TOWN_MSG.invite, (c, m: { userId: string }) => this.invite(c, m));
    this.onMessage(TOWN_MSG.inviteAnswer, (c, m: InviteAnswer) => void this.answerInvite(c, m));
  }

  async onAuth(_c: Client, options: { token?: string }): Promise<UserRecord> {
    const u = await userFromToken(ctx().repo, options?.token);
    if (!u) throw new Error("unauthorized");
    return u;
  }

  async onJoin(client: Client, options: { learning?: unknown; native?: unknown; at?: unknown; pos?: unknown }, user: UserRecord): Promise<void> {
    const learning: LearningLang = isLearningLang(options?.learning) ? options.learning : "en";
    const native: NativeLang = isNativeLang(options?.native) ? options.native : user.native;
    // One presence per account: a second tab replaces the first.
    const old = online.get(user.id);
    if (old) old.client.leave(SEAT_REPLACED_CODE);
    const player: TownPlayer = { id: user.id, name: user.name, ...lobbySpawn(this.lobby, options?.at, options?.pos), sprite: "hero_town", learning, native };
    const me: Present = { player, client, room: this, lastStep: 0, blocked: new Set(user.social.blocked), chatFreeText: user.settings.chatFreeText, seen: new Set() };
    client.userData = { userId: user.id };
    online.set(user.id, me);
    const { repo } = ctx();
    const names = async (ids: string[]) => (await Promise.all(ids.map((id) => repo.getUser(id)))).filter((x): x is UserRecord => !!x);
    client.send(TOWN_MSG.init, {
      you: player,
      // only the players nearby (a channel of ~50 spread over the city): the rest appear as they come into view
      players: this.presentHere().filter((p) => p.player.id !== user.id && cellDist(p.player, player) <= TOWN.viewEnterCells).map((p) => p.player),
      friends: (await names(user.social.friends)).map((f) => ({ id: f.id, name: f.name, online: online.has(f.id) })),
      requests: (await names(user.social.requests)).map((f) => ({ id: f.id, name: f.name })),
      blocked: user.social.blocked,
    });
    for (const p of this.presentHere()) {
      if (p === me || cellDist(p.player, player) > TOWN.viewEnterCells) continue;
      me.seen.add(p.player.id); p.seen.add(player.id);
      p.client.send(TOWN_MSG.joined, player);
    }
    for (const fid of user.social.friends) online.get(fid)?.client.send(TOWN_MSG.friendUpdate, { id: user.id, name: user.name, online: true });
  }

  async onLeave(client: Client): Promise<void> {
    const id = this.userId(client);
    const me = id ? online.get(id) : undefined;
    if (!id || !me || me.client !== client) return;
    online.delete(id);
    for (const p of this.presentHere()) if (p.seen.delete(id)) p.client.send(TOWN_MSG.left, { id });
    const u = await ctx().repo.getUser(id);
    for (const fid of u?.social.friends ?? []) online.get(fid)?.client.send(TOWN_MSG.friendUpdate, { id, name: me.player.name, online: false });
  }

  private userId(c: Client): string | null {
    return (c.userData as { userId?: string } | undefined)?.userId ?? null;
  }

  private me(c: Client): Present | null {
    const id = this.userId(c);
    const p = id ? online.get(id) : undefined;
    return p && p.client === c ? p : null;
  }

  private presentHere(): Present[] {
    return [...online.values()].filter((p) => p.room === this);
  }

  // ---- movement -------------------------------------------------------------
  /**
   * Smooth walking (2026-11-30): the client moves freely on its fine walk mask and reports its cell (a neighbour of the
   * last one, diagonals too) and its feet inside it; a report in the same cell only updates the feet.
   */
  private move(c: Client, m: { x: number; y: number; px?: number; py?: number }): void {
    const me = this.me(c);
    if (!me || !Number.isInteger(m?.x) || !Number.isInteger(m?.y)) return;
    const now = Date.now();
    const dx = Math.abs(m.x - me.player.x), dy = Math.abs(m.y - me.player.y);
    // Walking diagonally past a cell corner changes the x cell and then the y cell a few ms apart, and a slow frame
    // can skip a cell: allow up to 2 cells per message from a small step budget (one step per minStepMs, burst of 3),
    // so a normal walk is never snapped back (direction review 12/04: the walk to the adventure gate stopped halfway).
    const need = Math.max(dx, dy);
    const budget = Math.min(3, (me.stepBudget ?? 3) + (now - me.lastStep) / TOWN.minStepMs);
    if (need > 2 || !lobbyWalkable(this.lobby, m.x, m.y) || (need > 0 && budget < need)) {
      c.send(TOWN_MSG.moveRejected, { x: me.player.x, y: me.player.y, px: me.player.px, py: me.player.py });
      return;
    }
    me.stepBudget = budget - need;
    me.lastStep = now;
    const f = feetInCell(m.x, m.y, m.px, m.py);
    me.player.x = m.x;
    me.player.y = m.y;
    if (f) { me.player.px = f.px; me.player.py = f.py; } else { delete me.player.px; delete me.player.py; }
    // nearby players get the move; players crossing the view edge appear / disappear for each other
    const moved = { id: me.player.id, x: m.x, y: m.y, ...(f ?? {}) };
    for (const p of this.presentHere()) {
      if (p === me) continue;
      const d = cellDist(p.player, me.player), id = p.player.id;
      if (me.seen.has(id)) {
        if (d > TOWN.viewLeaveCells) {
          me.seen.delete(id); p.seen.delete(me.player.id);
          c.send(TOWN_MSG.left, { id }); p.client.send(TOWN_MSG.left, { id: me.player.id });
        } else p.client.send(TOWN_MSG.moved, moved);
      } else if (d <= TOWN.viewEnterCells) {
        me.seen.add(id); p.seen.add(me.player.id);
        c.send(TOWN_MSG.joined, p.player); p.client.send(TOWN_MSG.joined, me.player);
      }
    }
  }

  // ---- chat -------------------------------------------------------------------
  private async chat(c: Client, m: ChatSend): Promise<void> {
    const me = this.me(c);
    if (!me || !m || typeof m !== "object") return;
    const user = await ctx().repo.getUser(me.player.id);
    if (!user) return;
    if ((user.flags.mutedUntil ?? 0) > Date.now()) { c.send(TOWN_MSG.chatRejected, { reason: "muted" }); return; }
    const tk = takeToken(me.bucket, Date.now());
    me.bucket = tk.bucket;
    if (!tk.ok) { c.send(TOWN_MSG.chatRejected, { reason: "rate-limited" }); return; }
    const bubble: ChatBubble = { id: randomUUID(), fromUserId: me.player.id, fromName: me.player.name, at: Date.now(), lang: me.player.native };
    if (m.kind === "text" && typeof m.text === "string") {
      const reason = validateChatText(m.text);
      if (reason) { c.send(TOWN_MSG.chatRejected, { reason }); return; }
      bubble.text = filter.clean(m.text.trim()).text;
    } else if (m.kind === "emote" && (EMOTES as readonly string[]).includes(m.emote)) {
      bubble.emote = m.emote;
    } else if (m.kind === "preset" && (PRESET_PHRASES as readonly string[]).includes(m.phrase)) {
      bubble.phrase = m.phrase;
    } else return;
    recentBubbles.set(bubble.id, { from: me.player.id, text: bubble.text, at: bubble.at });
    for (const [id, b] of recentBubbles) if (Date.now() - b.at > 10 * 60_000) recentBubbles.delete(id);
    for (const other of this.presentHere()) {
      if (other !== me) {
        if (!isNearby(me.player, other.player)) continue;
        if (other.blocked.has(me.player.id) || me.blocked.has(other.player.id)) continue;
        if (bubble.text && !other.chatFreeText) continue;
      }
      other.client.send(TOWN_MSG.bubble, bubble);
    }
    void this.countTownGoal(me.player.id);
  }

  /** Daily goal "say hi in town": the first chat / emote / phrase of the day counts (one write per player per day). */
  private townGoalDone = new Map<string, string>();
  private async countTownGoal(userId: string): Promise<void> {
    const day = utcDayKey(Date.now());
    if (this.townGoalDone.get(userId) === day) return;
    this.townGoalDone.set(userId, day);
    const { repo } = ctx();
    await withUserLock(userId, async () => {
      const u = await repo.getUser(userId);
      if (u && countGoal(u, "town", 1)) await repo.saveUser(u);
    });
  }

  private async moderate(c: Client, m: ChatModeration): Promise<void> {
    const me = this.me(c);
    if (!me || !m) return;
    const { repo } = ctx();
    if (m.kind === "block" || m.kind === "unblock") {
      if (typeof m.userId !== "string" || m.userId === me.player.id) return;
      await withUserLock(me.player.id, async () => {
        const u = await repo.getUser(me.player.id);
        if (!u) return;
        const set = new Set(u.social.blocked);
        if (m.kind === "block") set.add(m.userId); else set.delete(m.userId);
        u.social.blocked = [...set].slice(0, 500);
        if (m.kind === "block") u.social.friends = u.social.friends.filter((f) => f !== m.userId);
        await repo.saveUser(u);
        me.blocked = set;
      });
      return;
    }
    if (m.kind === "report") {
      const b = recentBubbles.get(m.bubbleId);
      if (!b || b.from === me.player.id) return;
      await withUserLock(b.from, async () => {
        const target = await repo.getUser(b.from);
        if (!target) return;
        const now = Date.now();
        // kept 7 days with the reported line, for the moderators (admin page); one report per reporter per day
        const reports = (target.flags.reports ?? []).filter((r) => now - r.at < 7 * DAY && !(r.by === me.player.id && now - r.at < DAY));
        reports.push({ by: me.player.id, at: now, ...(b.text ? { text: b.text.slice(0, 200) } : {}) });
        target.flags.reports = reports.slice(-30);
        // Distinct reporters within 24h auto-mute for a day pending moderator review.
        if (new Set(reports.filter((r) => now - r.at < DAY).map((r) => r.by)).size >= CHAT.autoMuteReports) target.flags.mutedUntil = now + DAY;
        await repo.saveUser(target);
      });
    }
  }

  // ---- friends ----------------------------------------------------------------
  private async friend(c: Client, m: FriendAction): Promise<void> {
    const me = this.me(c);
    if (!me || !m || typeof m.userId !== "string" || m.userId === me.player.id) return;
    const { repo } = ctx();
    const a = me.player.id, b = m.userId;
    await withUserLock([a, b], async () => {
      const [ua, ub] = await Promise.all([repo.getUser(a), repo.getUser(b)]);
      if (!ua || !ub) return;
      if (m.kind === "request") {
        if (ub.social.blocked.includes(a) || ua.social.friends.includes(b)) return;
        if (ua.social.requests.includes(b)) {
          // they already asked us: accept straight away
          m = { kind: "accept", userId: b };
        } else {
          if (!ub.social.requests.includes(a)) ub.social.requests = [...ub.social.requests, a].slice(-100);
          await repo.saveUser(ub);
          online.get(b)?.client.send(TOWN_MSG.friendUpdate, { id: a, name: ua.name, request: true });
          return;
        }
      }
      if (m.kind === "accept" && ua.social.requests.includes(b)) {
        ua.social.requests = ua.social.requests.filter((x) => x !== b);
        ua.social.friends = [...new Set([...ua.social.friends, b])];
        ub.social.friends = [...new Set([...ub.social.friends, a])];
        ub.social.requests = ub.social.requests.filter((x) => x !== a);
      } else if (m.kind === "decline") {
        ua.social.requests = ua.social.requests.filter((x) => x !== b);
      } else if (m.kind === "remove") {
        ua.social.friends = ua.social.friends.filter((x) => x !== b);
        ub.social.friends = ub.social.friends.filter((x) => x !== a);
      } else return;
      await repo.saveUser(ua);
      await repo.saveUser(ub);
      const isFriend = ua.social.friends.includes(b);
      c.send(TOWN_MSG.friendUpdate, { id: b, name: ub.name, online: online.has(b), friend: isFriend });
      online.get(b)?.client.send(TOWN_MSG.friendUpdate, { id: a, name: ua.name, online: true, friend: isFriend });
    });
  }

  // ---- duel invitations -------------------------------------------------------
  private invite(c: Client, m: { userId: string }): void {
    const me = this.me(c);
    if (!me || typeof m?.userId !== "string") return;
    const target = online.get(m.userId);
    if (!target) { c.send(TOWN_MSG.inviteResult, { ok: false, reason: "offline" }); return; }
    if (target.blocked.has(me.player.id)) { c.send(TOWN_MSG.inviteResult, { ok: false, reason: "blocked" }); return; }
    if (target.player.learning !== me.player.learning) { c.send(TOWN_MSG.inviteResult, { ok: false, reason: "different-language" }); return; }
    pendingInvites.set(target.player.id, { fromId: me.player.id, at: Date.now() });
    target.client.send(TOWN_MSG.invited, { fromId: me.player.id, fromName: me.player.name, learning: me.player.learning });
  }

  private async answerInvite(c: Client, m: InviteAnswer): Promise<void> {
    const me = this.me(c);
    if (!me || typeof m?.fromId !== "string") return;
    const inv = pendingInvites.get(me.player.id);
    if (!inv || inv.fromId !== m.fromId || Date.now() - inv.at > 60_000) return;
    pendingInvites.delete(me.player.id);
    const from = online.get(m.fromId);
    if (!from) return;
    if (!m.accept) { from.client.send(TOWN_MSG.inviteResult, { ok: false, reason: "declined" }); return; }
    const { repo } = ctx();
    const [ua, ub] = await Promise.all([repo.getUser(from.player.id), repo.getUser(me.player.id)]);
    if (!ua || !ub) return;
    const lang = from.player.learning;
    const ba = ua.bands[lang] ?? "A1", bb = ub.bands[lang] ?? "A1";
    const levels = cefrCompatible(ba, bb) ? questionLevels(ba, bb) : [ba, bb].sort() as typeof ba[];
    const seat = (p: Present, u: UserRecord, sprite: string) => ({ userId: u.id, name: u.name, native: p.player.native, rating: u.ratings[lang] ?? 1000, sprite });
    const reservations = await createBattle({ learning: lang, levels, seats: [seat(from, ua, "hero"), seat(me, ub, "rival")], friendly: true });
    from.client.send(TOWN_MSG.matched, { reservation: reservations[0] });
    me.client.send(TOWN_MSG.matched, { reservation: reservations[1] });
  }
}

/** Test helper: who is online in any town room. */
export function townOnline(): string[] {
  return [...online.keys()];
}
