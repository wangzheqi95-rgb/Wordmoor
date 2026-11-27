import { Room, type Client } from "colyseus";
import {
  BattleSession, createRng, IDK_CHOICE, MSG, type AnswerMsg, type Card, type CardMsg, type BotProfile, type Cefr, type LearningLang, type MatchStartMsg,
  type NativeLang, type RoundStartMsg, type Side,
} from "@lingo/shared";
import { randomInt } from "node:crypto";
import { ctx } from "../context.js";
import { settleBattle } from "../settle.js";

/** Design doc v3.6 §4.5: a third disconnect in the same match forfeits it. */
export const MAX_DROPS = 2;

export interface BattleSeat {
  userId: string | null;
  name: string;
  native: NativeLang;
  rating: number;
  sprite: string;
  bot?: BotProfile;
}

export interface BattleRoomOptions {
  learning: LearningLang;
  levels: Cefr[];
  seats: [BattleSeat, BattleSeat];
  /** Friendly match from a town invite: XP only, no coins, unrated. */
  friendly?: boolean;
  /** Words both players saw in their last ranked matches (avoided when possible). */
  avoid?: string[];
}

/**
 * Authoritative 1v1 battle. Questions, the correct answer, timing, damage and
 * rewards never leave the server until a round is resolved.
 */
export class BattleRoom extends Room {
  private opts!: BattleRoomOptions;
  private session!: BattleSession;
  private clientsBySide: [Client | null, Client | null] = [null, null];
  private sideBySession = new Map<string, Side>();
  private latency: [number, number] = [0, 0];
  private answerTimes: [number[], number[]] = [[], []];
  /** Disconnects per side in this match. */
  private drops: [number, number] = [0, 0];
  private started = false;
  private settled = false;
  private lastMatchStart: [MatchStartMsg | null, MatchStartMsg | null] = [null, null];
  private lastRoundStart: [RoundStartMsg | null, RoundStartMsg | null] = [null, null];
  private roundOpen = false;
  private timers = new Set<NodeJS.Timeout>();

  onCreate(options: BattleRoomOptions): void {
    const { config, bank } = ctx();
    this.opts = options;
    this.autoDispose = true;
    this.maxClients = options.seats.filter((s) => s.userId).length;
    this.setSeatReservationTime(config.joinTimeoutSec);
    this.session = new BattleSession(
      {
        bank,
        rng: createRng(randomInt(2 ** 31)),
        now: () => Date.now(),
        setTimer: (fn, ms) => this.later(fn, ms),
        clearTimer: (h) => { clearTimeout(h as NodeJS.Timeout); this.timers.delete(h as NodeJS.Timeout); },
        send: (side, type, payload) => this.sendTo(side, type, payload),
      },
      {
        learning: options.learning,
        levels: options.levels,
        config: config.battle,
        introMs: config.introMs,
        avoid: options.avoid,
        participants: options.seats.map((s) => ({
          native: s.native,
          bot: s.bot,
          card: { name: s.name, rating: s.rating, isBot: !s.userId, sprite: s.sprite },
        })) as never,
      },
    );
    this.session.onFinish = (summary) => void this.settle(summary);

    this.onMessage(MSG.card, (client, msg: CardMsg) => {
      const side = this.sideOf(client);
      if (side === null) return;
      this.session.useCard(side, Number(msg?.round), String(msg?.card) as Card);
    });
    this.onMessage(MSG.answer, (client, msg: AnswerMsg) => {
      const side = this.sideOf(client);
      if (side === null || !msg || typeof msg !== "object") return;
      if (this.session.answer(side, Number(msg.round), Number(msg.choice), this.latency[side])) {
        const el = this.session.answerElapsed(side);
        if (el !== null && Number(msg.choice) !== IDK_CHOICE) this.answerTimes[side].push(el); // "I don't know" is not a timed answer
      }
    });
    this.onMessage(MSG.pong, (client, msg: { t: number }) => {
      const side = this.sideOf(client);
      if (side === null || typeof msg?.t !== "number") return;
      const rtt = Math.max(0, Date.now() - msg.t);
      this.latency[side] = this.latency[side] ? this.latency[side] * 0.7 + (rtt / 2) * 0.3 : rtt / 2;
    });
    const ping = setInterval(() => this.broadcast(MSG.ping, { t: Date.now() }), 2000);
    this.timers.add(ping as unknown as NodeJS.Timeout);

    // If someone never shows up, the present player wins by forfeit (no rewards: idle rule).
    this.later(() => {
      if (this.started) return;
      const present = ([0, 1] as Side[]).filter((s) => this.clientsBySide[s]);
      if (present.length === 0) { void this.disconnect(); return; }
      this.started = true;
      this.session.start();
      for (const s of [0, 1] as Side[]) if (!this.clientsBySide[s] && this.opts.seats[s].userId) this.session.forfeit(s);
    }, (config.joinTimeoutSec + 1) * 1000);
  }

  onJoin(client: Client, options: { userId?: string }): void {
    const side = this.opts.seats.findIndex((s) => s.userId && s.userId === options?.userId) as Side | -1;
    if (side === -1) throw new Error("not a participant");
    this.clientsBySide[side] = client;
    this.sideBySession.set(client.sessionId, side);
    client.userData = { side };
    const humans = this.opts.seats.filter((s) => s.userId).length;
    const joined = this.clientsBySide.filter(Boolean).length;
    if (!this.started && joined >= humans) {
      this.started = true;
      this.session.start();
    }
  }

  /** Non-consented disconnect: keep the seat for the grace period (Colyseus 0.18 onDrop). */
  async onDrop(client: Client): Promise<void> {
    const side = this.sideBySession.get(client.sessionId);
    if (side === undefined) return;
    this.clientsBySide[side] = null;
    if (!this.session.isRunning) return;
    // v3.6: more than two disconnects in one match = forfeit
    this.drops[side]++;
    if (this.drops[side] > MAX_DROPS) { this.session.forfeit(side); return; }
    this.sendTo((1 - side) as Side, MSG.opponentStatus, { connected: false });
    try {
      await this.allowReconnection(client, ctx().config.reconnectGraceSec);
    } catch {
      /* grace expired: onLeave follows and forfeits */
    }
  }

  onReconnect(client: Client): void {
    const side = this.sideBySession.get(client.sessionId);
    if (side === undefined) return;
    this.clientsBySide[side] = client;
    client.userData = { side };
    this.sendTo((1 - side) as Side, MSG.opponentStatus, { connected: true });
    this.resync(side);
  }

  /** The player is really gone (left on purpose, or did not come back in time). */
  onLeave(client: Client): void {
    const side = this.sideBySession.get(client.sessionId);
    if (side === undefined) return;
    this.clientsBySide[side] = null;
    if (this.session.isRunning) this.session.forfeit(side);
  }

  onDispose(): void {
    this.session?.dispose();
    for (const t of this.timers) { clearTimeout(t); clearInterval(t); }
    this.timers.clear();
  }

  private later(fn: () => void, ms: number): NodeJS.Timeout {
    const h = setTimeout(() => { this.timers.delete(h); fn(); }, ms);
    this.timers.add(h);
    return h;
  }

  private sideOf(client: Client): Side | null {
    const s = (client.userData as { side?: Side } | undefined)?.side;
    return s === 0 || s === 1 ? s : null;
  }

  private sendTo(side: Side, type: string, payload: unknown): void {
    if (type === MSG.matchStart) this.lastMatchStart[side] = payload as MatchStartMsg;
    if (type === MSG.roundStart) { this.lastRoundStart[side] = payload as RoundStartMsg; this.roundOpen = true; }
    if (type === MSG.roundResult) this.roundOpen = false;
    this.clientsBySide[side]?.send(type, payload);
  }

  private resync(side: Side): void {
    const ms = this.lastMatchStart[side];
    if (!ms) return;
    const other = (1 - side) as Side;
    const st = this.session.state;
    this.clientsBySide[side]?.send(MSG.matchStart, {
      ...ms, resume: { round: st.round, hp: { you: st.players[side].hp, opponent: st.players[other].hp } },
    });
    const rs = this.lastRoundStart[side];
    if (this.roundOpen && rs) this.clientsBySide[side]?.send(MSG.roundStart, rs);
  }

  private async settle(summary: Parameters<NonNullable<BattleSession["onFinish"]>>[0]): Promise<void> {
    if (this.settled) return;
    this.settled = true;
    const { repo } = ctx();
    const botSeat = this.opts.seats.find((s) => !s.userId);
    try {
      const ends = await settleBattle(repo, {
        learning: this.opts.learning,
        userIds: [this.opts.seats[0].userId, this.opts.seats[1].userId],
        botRating: botSeat ? botSeat.rating : null,
        summary,
        answerTimes: this.answerTimes,
        friendly: !!this.opts.friendly,
      });
      for (const side of [0, 1] as Side[]) if (ends[side]) this.sendTo(side, MSG.battleEnd, ends[side]);
    } catch (err) {
      console.error("settle failed", err);
      this.broadcast(MSG.error, { message: "settle-failed" });
    }
    this.later(() => void this.disconnect(), 3000);
  }
}
