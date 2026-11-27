import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { matchMaker } from "colyseus";
import { DEFAULT_BATTLE_CONFIG, ECONOMY, ELO, MSG, type BattleEndMsg, type MatchStartMsg, type RoundStartMsg } from "@lingo/shared";
import { startGameServer, type GameServer } from "../src/index.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";

let server: GameServer;
let base: string;

beforeAll(async () => {
  server = await startGameServer(
    {
      port: 0,
      dataFile: null,
      battle: { ...DEFAULT_BATTLE_CONFIG, roundTimeMs: 2000, interRoundMs: 30 },
      introMs: 30,
      queue: { baseWindow: 100, windowPerSec: 40, maxWindow: 600, botAfterMs: 600 },
      reconnectGraceSec: 3,
      joinTimeoutSec: 5,
    },
    new LocalJsonRepository(null),
  );
  base = `localhost:${server.port}`;
});

afterAll(async () => {
  await server?.close();
});

async function guest(native: string) {
  const res = await fetch(`http://${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native }) });
  return (await res.json()) as { userId: string; token: string; name: string };
}

async function me(token: string) {
  const res = await fetch(`http://${base}/api/me`, { headers: { authorization: `Bearer ${token}` } });
  return (await res.json()) as { coins: number; ratings: Record<string, number>; xp: number };
}

type Strategy = "correct" | "wrong" | "none";

interface Player {
  client: Client;
  room?: Room;
  matchStart?: MatchStartMsg;
  rounds: RoundStartMsg[];
  end?: BattleEndMsg;
  ended: Promise<BattleEndMsg>;
  strategy: Strategy;
  onRound?: (r: RoundStartMsg, room: Room) => void;
}

/** Correct answer for the open round, read from the server-side room (test-only peek). */
function correctIndex(roomId: string): number {
  const room = matchMaker.getLocalRoomById(roomId) as unknown as { session: { question: { correctIndex: number } | null } };
  return room.session.question?.correctIndex ?? 0;
}

function wire(p: Player, room: Room, resolve: (e: BattleEndMsg) => void) {
  p.room = room;
  room.onMessage(MSG.matchStart, (m: MatchStartMsg) => { p.matchStart = m; });
  room.onMessage(MSG.roundStart, (m: RoundStartMsg) => {
    p.rounds.push(m);
    p.onRound?.(m, room);
    if (p.strategy === "none") return;
    const c = correctIndex(room.roomId);
    const choice = p.strategy === "correct" ? c : (c + 1) % 4;
    setTimeout(() => room.send(MSG.answer, { round: m.round, choice }), 20);
  });
  room.onMessage(MSG.roundResult, () => {});
  room.onMessage(MSG.opponentStatus, () => {});
  room.onMessage(MSG.ping, (m: unknown) => room.send(MSG.pong, m));
  room.onMessage(MSG.battleEnd, (m: BattleEndMsg) => { p.end = m; resolve(m); });
}

async function queueUp(token: string, native: string, strategy: Strategy, learning = "en", band = "A1"): Promise<Player> {
  const client = new Client(`ws://${base}`);
  let resolve!: (e: BattleEndMsg) => void;
  const p: Player = { client, rounds: [], strategy, ended: new Promise((r) => (resolve = r)) };
  const q = await client.joinOrCreate("queue", { token, learning, native, band });
  q.onMessage(MSG.queued, () => {});
  q.onMessage(MSG.error, () => {});
  q.onMessage(MSG.matched, async (m: { reservation: unknown }) => {
    const room = await client.consumeSeatReservation(m.reservation as never);
    void q.leave();
    wire(p, room, resolve);
  });
  return p;
}

describe("server integration", () => {
  it("rejects queue joins without a valid token", async () => {
    const client = new Client(`ws://${base}`);
    await expect(client.joinOrCreate("queue", { token: "nope", learning: "en", native: "en" })).rejects.toBeTruthy();
  });

  it("matches two humans with different native languages and plays a full authoritative battle", async () => {
    const a = await guest("zh-Hant");
    const b = await guest("es");
    const pa = await queueUp(a.token, "zh-Hant", "correct");
    const pb = await queueUp(b.token, "es", "wrong");
    const [ea, eb] = await Promise.all([pa.ended, pb.ended]);

    expect(pa.matchStart!.opponent.name).toBe(b.name);
    expect(pa.matchStart!.opponent.isBot).toBe(false);
    // same prompt word, options in each player's own language
    expect(pa.rounds[0].question.lemma).toBe(pb.rounds[0].question.lemma);
    expect(pa.rounds[0].question.options).not.toEqual(pb.rounds[0].question.options);

    expect(ea.result).toBe("win");
    expect(eb.result).toBe("loss");
    expect(ea.reason).toBe("hp");
    expect(ea.practice).toBe(false);
    expect(ea.coins!.earned).toBe(ECONOMY.winCoins + ECONOMY.firstWinBonus);
    expect(eb.coins!.earned).toBe(ECONOMY.lossCoins);
    expect(ea.rating).toEqual({ before: 1000, after: 1000 + ELO.kNew / 2 });
    expect(eb.rating).toEqual({ before: 1000, after: 1000 - ELO.kNew / 2 });
    expect(eb.missed.length).toBeGreaterThan(0);
    expect(ea.missed.length).toBe(0);

    // the scripted player answered in ~20 ms every round: anti-cheat counted those answers
    expect((await server.context.repo.getUser(a.userId))!.flags.fastAnswers).toBeGreaterThanOrEqual(3);
    expect((await server.context.repo.getUser(b.userId))!.flags.fastAnswers).toBeGreaterThanOrEqual(0);
    // daily goals: the finished match counts as "play a battle"; ~20 ms answers do not count as "correct words"
    const ga = (await server.context.repo.getUser(a.userId))!.goals!;
    for (const g of ga.goals) {
      if (g.kind === "battle") expect(g.progress).toBe(1);
      if (g.kind === "correct") expect(g.progress).toBe(0);
    }
    const profA = await me(a.token);
    expect(profA.coins).toBe(ea.coins!.earned);
    expect(profA.ratings.en).toBe(ea.rating!.after);
    expect(profA.xp).toBeGreaterThan(0);
    const lb = (await (await fetch(`http://${base}/api/leaderboard/en`)).json()) as { rows: { userId: string }[] };
    expect(lb.rows[0].userId).toBe(a.userId);
  }, 60_000);

  it("falls back to a bot when nobody else is queueing, with reduced, capped rewards", async () => {
    const g = await guest("ja");
    const p = await queueUp(g.token, "ja", "correct", "es");
    const end = await p.ended;
    expect(p.matchStart!.opponent.isBot).toBe(true);
    expect(p.matchStart!.opponent.name.startsWith("monster.")).toBe(true);
    expect(["win", "draw", "loss"]).toContain(end.result);
    if (end.result === "win") expect(end.coins!.earned).toBe(Math.floor(ECONOMY.winCoins * ECONOMY.botMultiplier));
    expect(end.coins!.earned).toBeLessThanOrEqual(ECONOMY.botDailyCap);
    expect(Math.abs(end.rating!.after - end.rating!.before)).toBeLessThanOrEqual(ELO.kBot);
  }, 60_000);

  it("rejects wrong-round / duplicate answers and an idle player earns nothing", async () => {
    const a = await guest("en");
    const b = await guest("en");
    const pa = await queueUp(a.token, "en", "correct", "ja");
    const pb = await queueUp(b.token, "en", "none", "ja");
    pb.onRound = (r, room) => {
      room.send(MSG.answer, { round: r.round + 5, choice: 0 }); // wrong round: ignored
      room.send(MSG.answer, { round: r.round, choice: 99 }); // invalid choice: ignored
    };
    const [ea, eb] = await Promise.all([pa.ended, pb.ended]);
    expect(ea.result).toBe("win");
    expect(eb.coins!.earned).toBe(0);
  }, 60_000);

  it("a player who leaves on purpose forfeits", async () => {
    const a = await guest("zh-Hans");
    const b = await guest("en");
    const pa = await queueUp(a.token, "zh-Hans", "none", "es");
    const pb = await queueUp(b.token, "en", "none", "es");
    pb.onRound = (r, room) => { if (r.round === 1) void room.leave(true); };
    const ea = await pa.ended;
    expect(ea.result).toBe("win");
    expect(ea.reason).toBe("forfeit");
    // early forfeit + idle: no farming value
    expect(ea.coins!.earned).toBe(0);
  }, 60_000);

  it("a dropped player is reconnected automatically and resumes within the grace period", async () => {
    const a = await guest("es");
    const b = await guest("ja");
    const pa = await queueUp(a.token, "es", "correct", "zh");
    const pb = await queueUp(b.token, "ja", "wrong", "zh");
    let dropped = false;
    let reconnected = false;
    pb.onRound = (r, room) => {
      if (r.round !== 2 || dropped) return;
      dropped = true;
      room.reconnection.minUptime = 0;
      room.onReconnect(() => { reconnected = true; pb.strategy = "wrong"; });
      pb.strategy = "none";
      void room.leave(false); // close without consent = a network drop; the SDK reconnects by itself
    };
    const ea = await pa.ended;
    expect(dropped).toBe(true);
    expect(reconnected).toBe(true);
    expect(pb.matchStart!.resume!.round).toBeGreaterThanOrEqual(1); // server re-sent state on reconnect
    expect(ea.result).toBe("win");
    expect(ea.reason).toBe("hp");
    expect((await pb.ended).result).toBe("loss");
  }, 60_000);

  it("a dropped player who never returns forfeits after the grace period", async () => {
    const a = await guest("es");
    const b = await guest("ja");
    const pa = await queueUp(a.token, "es", "none", "zh");
    const pb = await queueUp(b.token, "ja", "none", "zh");
    pb.onRound = (r, room) => {
      if (r.round !== 1) return;
      room.reconnection.enabled = false;
      void room.leave(false);
    };
    const ea = await pa.ended;
    expect(ea.result).toBe("win");
    expect(ea.reason).toBe("forfeit");
  }, 60_000);
});
