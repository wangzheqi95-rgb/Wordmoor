import { Client, CloseCode, type Room } from "@colyseus/sdk";
import { MSG, type Cefr, type LearningLang, type NativeLang, type Card } from "@lingo/shared";
import type { BattleDriver, BattleHandlers } from "../battle/driver";
import { t } from "../i18n";
import { ensureAccount } from "./api";
import { serverWsUrl } from "./config";

/**
 * Online play: join the server's matchmaking queue, then the battle room the
 * server reserves for us. The server decides questions, timing and rewards.
 */
export class OnlineDriver implements BattleDriver {
  private client = new Client(serverWsUrl());
  private queue: Room | null = null;
  private battle: Room | null = null;
  private disposed = false;
  private ended = false;

  /** With `reservation`, skip matchmaking and join that (server-reserved) battle directly. */
  constructor(private learning: LearningLang, private native: NativeLang, private band: Cefr, private reservation?: unknown) {}

  start(h: BattleHandlers): void {
    h.status({ kind: "connecting" });
    void this.run(h).catch((err) => {
      console.warn("online error", err);
      if (!this.disposed) h.status({ kind: "error", message: t("battle.connectFail") });
    });
  }

  private async run(h: BattleHandlers): Promise<void> {
    if (this.reservation) {
      const battle = await this.client.consumeSeatReservation(this.reservation as never);
      this.battle = battle;
      if (this.disposed) { void battle.leave(); return; }
      this.wire(battle, h);
      return;
    }
    const account = await ensureAccount(this.native);
    if (this.disposed) return;
    const queue = await this.client.joinOrCreate("queue", {
      token: account.token, learning: this.learning, native: this.native, band: this.band,
    });
    this.queue = queue;
    if (this.disposed) { void queue.leave(); return; }
    h.status({ kind: "searching", waitedMs: 0 });
    queue.onMessage(MSG.queued, (m: { waitedMs: number }) => h.status({ kind: "searching", waitedMs: m.waitedMs }));
    queue.onMessage(MSG.error, (m: { message: string }) => h.status({ kind: "error", message: m.message }));
    queue.onMessage(MSG.matched, async (m: { reservation: unknown }) => {
      try {
        const battle = await this.client.consumeSeatReservation(m.reservation as never);
        this.battle = battle;
        void queue.leave();
        this.queue = null;
        if (this.disposed) { void battle.leave(); return; }
        this.wire(battle, h);
      } catch (err) {
        console.warn(err);
        h.status({ kind: "error", message: t("battle.connectFail") });
      }
    });
  }

  private wire(room: Room, h: BattleHandlers): void {
    room.onMessage(MSG.matchStart, (m) => h.matchStart(m));
    room.onMessage(MSG.roundStart, (m) => h.roundStart(m));
    room.onMessage(MSG.roundResult, (m) => h.roundResult(m));
    room.onMessage(MSG.battleEnd, (m) => { this.ended = true; h.battleEnd(m); });
    room.onMessage(MSG.opponentStatus, (m) => h.opponentStatus(m));
    room.onMessage(MSG.cardUsed, (m) => h.cardUsed(m));
    room.onMessage(MSG.ping, (m: { t: number }) => room.send(MSG.pong, m));
    // The SDK reconnects automatically after a network drop; the server keeps the seat for a
    // grace period and re-sends the match state (matchStart.resume + the open round) on return.
    room.reconnection.minUptime = 0;
    room.onLeave((code) => {
      if (this.disposed || this.ended || code === CloseCode.CONSENTED || code === CloseCode.NORMAL_CLOSURE) return;
      h.status({ kind: "error", message: t("battle.connectFail") });
    });
  }

  useCard(round: number, card: Card): void {
    this.battle?.send(MSG.card, { round, card });
  }

  answer(round: number, choice: number): void {
    this.battle?.send(MSG.answer, { round, choice });
  }

  dispose(): void {
    this.disposed = true;
    void this.queue?.leave();
    void this.battle?.leave();
    this.queue = null;
    this.battle = null;
  }
}
