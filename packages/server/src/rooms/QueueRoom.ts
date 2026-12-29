import { Room, type Client } from "colyseus";
import { createBattle } from "../battleFactory.js";
import {
  botProfileFor, MONSTER_KEYS, isCefr, isLearningLang, isNativeLang, isSameLanguage, MSG, questionLevels, cefrForRating,
  type Cefr, type LearningLang, type NativeLang, SEAT_REPLACED_CODE,
} from "@lingo/shared";
import { randomInt } from "node:crypto";
import { ratingOf, userFromToken } from "../auth.js";
import { ctx } from "../context.js";
import { MatchQueue, type Ticket } from "../matchmaking.js";
import type { UserRecord } from "../repo/types.js";
import type { BattleRoomOptions, BattleSeat } from "./BattleRoom.js";


interface Waiting {
  ticket: Ticket;
  client: Client;
  user: UserRecord;
  native: NativeLang;
}

/**
 * Single lobby room holding everyone who is looking for a match. A timer runs
 * the pure MatchQueue; matched players get a seat reservation for a new
 * BattleRoom created by the server (clients can never create battle rooms).
 */
export class QueueRoom extends Room {
  private queue!: MatchQueue;
  private waiting = new Map<string, Waiting>();
  private interval: NodeJS.Timeout | null = null;
  private busy = false;

  onCreate(): void {
    this.maxClients = 5000;
    this.autoDispose = false;
    this.queue = new MatchQueue(ctx().config.queue);
    this.interval = setInterval(() => void this.tick(), 250);
  }

  async onAuth(_client: Client, options: { token?: string }): Promise<UserRecord> {
    const user = await userFromToken(ctx().repo, options?.token);
    if (!user) throw new Error("unauthorized");
    return user;
  }

  async onJoin(client: Client, options: { learning?: unknown; native?: unknown; band?: unknown }, user: UserRecord): Promise<void> {
    const { repo } = ctx();
    if (!isLearningLang(options?.learning) || !isNativeLang(options?.native) || isSameLanguage(options.learning, options.native)) {
      client.send(MSG.error, { message: "bad-options" });
      client.leave(4000);
      return;
    }
    const learning: LearningLang = options.learning;
    // Server keeps the authoritative band; the client's placement result only seeds it once.
    let band: Cefr | undefined = user.bands[learning];
    if (!band) {
      band = isCefr(options.band) ? options.band : cefrForRating(ratingOf(user, learning));
      user.bands[learning] = band;
      await repo.saveUser(user);
    }
    const ticket: Ticket = { id: client.sessionId, userId: user.id, learning, rating: ratingOf(user, learning), band, joinedAt: Date.now() };
    // Same account in two tabs: drop the older entry.
    for (const [id, w] of this.waiting) if (w.user.id === user.id) { this.waiting.delete(id); w.client.leave(SEAT_REPLACED_CODE); }
    this.queue.add(ticket);
    this.waiting.set(ticket.id, { ticket, client, user, native: options.native });
    client.send(MSG.queued, { waitedMs: 0 });
  }

  onLeave(client: Client): void {
    this.queue.remove(client.sessionId);
    this.waiting.delete(client.sessionId);
  }

  onDispose(): void {
    if (this.interval) clearInterval(this.interval);
  }

  private async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      const { pairs, bots } = this.queue.tick(now);
      for (const [a, b] of pairs) await this.startBattle([this.waiting.get(a.id)!, this.waiting.get(b.id)!]);
      for (const t of bots) await this.startBattle([this.waiting.get(t.id)!]);
      for (const w of this.waiting.values()) {
        const waited = now - w.ticket.joinedAt;
        if (Math.floor(waited / 1000) !== Math.floor((waited - 250) / 1000)) w.client.send(MSG.queued, { waitedMs: waited });
      }
    } finally {
      this.busy = false;
    }
  }

  private seat(w: Waiting): BattleSeat {
    return { userId: w.user.id, name: w.user.name, native: w.native, rating: w.ticket.rating, sprite: "hero" };
  }

  private async startBattle(players: Waiting[]): Promise<void> {
    players = players.filter(Boolean);
    if (players.length === 0) return;
    for (const p of players) this.waiting.delete(p.ticket.id);
    let seats: [BattleSeat, BattleSeat];
    let levels: Cefr[];
    if (players.length === 2) {
      const [a, b] = players;
      seats = [this.seat(a), { ...this.seat(b), sprite: "rival" }];
      levels = questionLevels(a.ticket.band, b.ticket.band);
    } else {
      const [a] = players;
      const bot = botProfileFor(a.ticket.rating);
      const monster = MONSTER_KEYS[randomInt(MONSTER_KEYS.length)];
      seats = [this.seat(a), { userId: null, name: `monster.${monster}`, native: a.native, rating: bot.rating, sprite: monster, bot }];
      levels = [a.ticket.band];
    }
    // v3.6: no word repeats within a player's last 5 ranked matches
    const avoid = [...new Set(players.flatMap((p) => p.user.recentPrompts ?? []))];
    const options: BattleRoomOptions = { learning: players[0].ticket.learning, levels, seats, avoid };
    try {
      const reservations = await createBattle(options);
      players.forEach((p, i) => p.client.send(MSG.matched, { reservation: reservations[i] }));
    } catch (err) {
      console.error("failed to create battle", err);
      for (const p of players) p.client.send(MSG.error, { message: "match-failed" });
    }
  }
}
