import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { CHAT, findPath, lobbyPath, DEFAULT_LOBBY, MSG, TOWN, TOWN_MSG, TOWN_SPAWN, type ChatBubble, type TownInitMsg, type BattleEndMsg } from "@lingo/shared";
import { startGameServer, type GameServer } from "../src/index.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";

let server: GameServer;
let base: string;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  server = await startGameServer({ port: 0, dataFile: null, introMs: 20, guestsPerIpPerHour: 1000 }, new LocalJsonRepository(null));
  base = `localhost:${server.port}`;
});
afterAll(async () => { await server?.close(); });

async function guest(native = "en") {
  return (await (await fetch(`http://${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native }) })).json()) as { userId: string; token: string; name: string };
}

interface P { g: Awaited<ReturnType<typeof guest>>; room: Room; client: Client; init: TownInitMsg; inbox: { type: string; msg: any }[] }

async function enter(learning = "en", native = "en"): Promise<P> {
  const g = await guest(native);
  const client = new Client(`ws://${base}`);
  const room = await client.joinOrCreate("town", { token: g.token, learning, native });
  const inbox: P["inbox"] = [];
  let init!: TownInitMsg;
  const got = new Promise<void>((r) => room.onMessage(TOWN_MSG.init, (m: TownInitMsg) => { init = m; r(); }));
  room.onMessage("*", (type: string | number, msg: unknown) => inbox.push({ type: String(type), msg }));
  await got;
  return { g, room, client, init, inbox };
}

const waitFor = async (p: P, type: string, pred: (m: any) => boolean = () => true, ms = 3000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const hit = p.inbox.find((x) => x.type === type && pred(x.msg));
    if (hit) return hit.msg;
    await sleep(20);
  }
  throw new Error(`timeout waiting for ${type}`);
};

async function walk(p: P, steps: [number, number][]) {
  let { x, y } = TOWN_SPAWN;
  for (const [dx, dy] of steps) { x += dx; y += dy; p.room.send(TOWN_MSG.move, { x, y }); await sleep(TOWN.minStepMs + 15); }
  return { x, y };
}

describe("town", () => {
  it("players see each other join, move (validated) and leave", async () => {
    const a = await enter();
    const b = await enter();
    expect(b.init.players.some((p) => p.id === a.g.userId)).toBe(true);
    await waitFor(a, TOWN_MSG.joined, (m) => m.id === b.g.userId);
    await walk(b, [[1, 0]]);
    await waitFor(a, TOWN_MSG.moved, (m) => m.id === b.g.userId && m.x === TOWN_SPAWN.x + 1);
    b.room.send(TOWN_MSG.move, { x: TOWN_SPAWN.x + 5, y: TOWN_SPAWN.y }); // teleport attempt
    const back = await waitFor(b, TOWN_MSG.moveRejected);
    expect(back).toEqual({ x: TOWN_SPAWN.x + 1, y: TOWN_SPAWN.y });
    await b.room.leave();
    await waitFor(a, TOWN_MSG.left, (m) => m.id === b.g.userId);
    await a.room.leave();
  });

  it("chat: nearby only, filtered, URL-blocked, rate-limited, emotes/presets, block", async () => {
    const a = await enter("en", "zh-Hant");
    const b = await enter("en", "es");
    a.room.send(TOWN_MSG.chat, { kind: "text", text: "hello you idiot" });
    const bub: ChatBubble = await waitFor(b, TOWN_MSG.bubble, (m) => m.fromUserId === a.g.userId);
    expect(bub.text).toBe("hello you *****");
    a.room.send(TOWN_MSG.chat, { kind: "text", text: "visit www.example.com" });
    expect(await waitFor(a, TOWN_MSG.chatRejected, (m) => m.reason === "url")).toBeTruthy();
    a.room.send(TOWN_MSG.chat, { kind: "text", text: "x".repeat(CHAT.maxChars + 1) });
    expect(await waitFor(a, TOWN_MSG.chatRejected, (m) => m.reason === "too-long")).toBeTruthy();
    await sleep(CHAT.refillMs * 2);
    a.room.send(TOWN_MSG.chat, { kind: "preset", phrase: "goodGame" });
    expect((await waitFor(b, TOWN_MSG.bubble, (m) => m.phrase === "goodGame")).fromName).toBe(a.g.name);
    a.room.send(TOWN_MSG.chat, { kind: "emote", emote: "wave" });
    await waitFor(b, TOWN_MSG.bubble, (m) => m.emote === "wave");
    for (let i = 0; i < 5; i++) a.room.send(TOWN_MSG.chat, { kind: "emote", emote: "heart" });
    expect(await waitFor(a, TOWN_MSG.chatRejected, (m) => m.reason === "rate-limited")).toBeTruthy();
    // b blocks a: b no longer receives a's bubbles
    b.room.send(TOWN_MSG.moderation, { kind: "block", userId: a.g.userId });
    await sleep(CHAT.refillMs * 2);
    b.inbox.length = 0;
    a.room.send(TOWN_MSG.chat, { kind: "preset", phrase: "hello" });
    await waitFor(a, TOWN_MSG.bubble, (m) => m.phrase === "hello"); // sender sees own bubble
    await sleep(200);
    expect(b.inbox.some((x) => x.type === TOWN_MSG.bubble)).toBe(false);
    expect((await server.context.repo.getUser(b.g.userId))!.social.blocked).toContain(a.g.userId);
    await a.room.leave(); await b.room.leave();
  }, 20_000); // waits out the chat refill several times (about 6 s)

  it("speech bubbles only reach players nearby", async () => {
    const a = await enter();
    const far = await enter();
    const near = await enter();
    // walk `far` to the round cottage in the south-west (about 16 cells away, outside the 12-cell radius)
    const route = findPath(TOWN_SPAWN, { x: 9, y: 20 });
    expect(route.length).toBeGreaterThan(12);
    let prev = TOWN_SPAWN;
    await walk(far, route.map((c) => { const d: [number, number] = [c.x - prev.x, c.y - prev.y]; prev = c; return d; }));
    await sleep(200);
    far.inbox.length = 0; near.inbox.length = 0;
    a.room.send(TOWN_MSG.chat, { kind: "preset", phrase: "hello" });
    await waitFor(near, TOWN_MSG.bubble, (m) => m.phrase === "hello");
    await sleep(300);
    expect(far.inbox.some((m) => m.type === TOWN_MSG.bubble)).toBe(false);
    for (const p of [a, far, near]) await p.room.leave();
  });

  it("only nearby players are sent moves; players appear and disappear at the view edge", async () => {
    const a = await enter();
    const b = await enter();
    await waitFor(a, TOWN_MSG.joined, (m) => m.id === b.g.userId);
    // b walks west out of view (the plaza's west edge is 25 cells from the spawn)
    const route = lobbyPath(DEFAULT_LOBBY, TOWN_SPAWN, { x: 0, y: 19 });
    let prev = TOWN_SPAWN;
    await walk(b, route.map((c) => { const d: [number, number] = [c.x - prev.x, c.y - prev.y]; prev = c; return d; }));
    await waitFor(a, TOWN_MSG.left, (m) => m.id === b.g.userId);
    await waitFor(b, TOWN_MSG.left, (m) => m.id === a.g.userId);
    a.inbox.length = 0;
    // moves out of view are not sent
    b.room.send(TOWN_MSG.move, { x: 0, y: 18 });
    await sleep(300);
    expect(a.inbox.some((x) => x.type === TOWN_MSG.moved)).toBe(false);
    // a newcomer at the spawn is told about a, not about b
    const c = await enter();
    expect(c.init.players.some((p) => p.id === a.g.userId)).toBe(true);
    expect(c.init.players.some((p) => p.id === b.g.userId)).toBe(false);
    // b walks back into view and both sides see each other again
    let at = { x: 0, y: 18 };
    const back = lobbyPath(DEFAULT_LOBBY, at, TOWN_SPAWN);
    for (const s of back) { b.room.send(TOWN_MSG.move, s); at = s; await sleep(TOWN.minStepMs + 15); }
    await waitFor(a, TOWN_MSG.joined, (m) => m.id === b.g.userId);
    for (const p of [a, b, c]) await p.room.leave();
  }, 30_000);

  it("a channel holds 50; the 51st goes to a new channel; 50 walking players stay responsive", async () => {
    const ps: P[] = [];
    for (let i = 0; i < 51; i++) ps.push(await enter());
    const rooms = new Set(ps.map((p) => p.room.roomId));
    expect(rooms.size).toBe(2);
    const full = ps.filter((p) => p.room.roomId === ps[0].room.roomId);
    expect(full.length).toBe(50);
    // everyone takes 6 steps back and forth at once; every move must be answered within the step budget
    const t0 = Date.now();
    for (let k = 0; k < 6; k++) {
      for (const p of full) p.room.send(TOWN_MSG.move, { x: TOWN_SPAWN.x + (k % 2 ? 0 : 1), y: TOWN_SPAWN.y });
      await sleep(TOWN.minStepMs + 15);
    }
    await sleep(300);
    expect(full.some((p) => p.inbox.some((x) => x.type === TOWN_MSG.moveRejected))).toBe(false);
    const got = full[0].inbox.filter((x) => x.type === TOWN_MSG.moved).length;
    expect(got).toBeGreaterThan(49 * 5); // all 49 others are in view at the spawn
    expect(Date.now() - t0).toBeLessThan(5000);
    for (const p of ps) await p.room.leave();
  }, 60_000);

  it("three distinct reports auto-mute the sender", async () => {
    const bad = await enter();
    const reporters = [await enter(), await enter(), await enter()];
    bad.room.send(TOWN_MSG.chat, { kind: "text", text: "spam spam" });
    const bub: ChatBubble = await waitFor(reporters[0], TOWN_MSG.bubble);
    for (const r of reporters) r.room.send(TOWN_MSG.moderation, { kind: "report", bubbleId: bub.id, reason: "spam" });
    await sleep(300);
    const u = (await server.context.repo.getUser(bad.g.userId))!;
    expect(u.flags.mutedUntil).toBeGreaterThan(Date.now());
    await sleep(CHAT.refillMs);
    bad.room.send(TOWN_MSG.chat, { kind: "text", text: "hi" });
    expect(await waitFor(bad, TOWN_MSG.chatRejected, (m) => m.reason === "muted")).toBeTruthy();
    for (const p of [bad, ...reporters]) await p.room.leave();
  });

  it("friends: request, accept, presence", async () => {
    const a = await enter();
    const b = await enter();
    a.room.send(TOWN_MSG.friend, { kind: "request", userId: b.g.userId });
    await waitFor(b, TOWN_MSG.friendUpdate, (m) => m.request && m.id === a.g.userId);
    b.room.send(TOWN_MSG.friend, { kind: "accept", userId: a.g.userId });
    await waitFor(a, TOWN_MSG.friendUpdate, (m) => m.friend === true && m.id === b.g.userId);
    expect((await server.context.repo.getUser(a.g.userId))!.social.friends).toEqual([b.g.userId]);
    await b.room.leave();
    await waitFor(a, TOWN_MSG.friendUpdate, (m) => m.id === b.g.userId && m.online === false);
    await a.room.leave();
  });

  it("invite to a friendly duel: both get seats, battle runs, no coins or rating change", async () => {
    const a = await enter("es", "en");
    const b = await enter("es", "ja");
    const c = await enter("ja", "en");
    a.room.send(TOWN_MSG.invite, { userId: c.g.userId });
    expect((await waitFor(a, TOWN_MSG.inviteResult)).reason).toBe("different-language");
    a.room.send(TOWN_MSG.invite, { userId: b.g.userId });
    const inv = await waitFor(b, TOWN_MSG.invited);
    expect(inv.fromId).toBe(a.g.userId);
    b.room.send(TOWN_MSG.inviteAnswer, { fromId: a.g.userId, accept: true });
    const [ra, rb] = await Promise.all([waitFor(a, TOWN_MSG.matched), waitFor(b, TOWN_MSG.matched)]);
    const ends = await Promise.all([[a, ra], [b, rb]].map(async ([p, r]: any) => {
      const room = await p.client.consumeSeatReservation(r.reservation);
      return new Promise<BattleEndMsg>((res) => {
        room.onMessage(MSG.matchStart, () => {});
        room.onMessage(MSG.roundResult, () => {});
        room.onMessage(MSG.ping, (m: unknown) => room.send(MSG.pong, m));
        room.onMessage(MSG.roundStart, (m: { round: number }) => room.send(MSG.answer, { round: m.round, choice: 0 }));
        room.onMessage(MSG.battleEnd, (m: BattleEndMsg) => res(m));
      });
    }));
    for (const e of ends) {
      expect(e.coins!.earned).toBe(0);
      expect(e.rating!.after).toBe(e.rating!.before);
    }
    for (const p of [a, b, c]) await p.room.leave();
  }, 120_000);

  it("house likes: once per day, not your own", async () => {
    const a = await guest(), b = await guest();
    const like = (who: typeof a, target: string) => fetch(`http://${base}/api/house/${target}/like`, { method: "POST", headers: { authorization: `Bearer ${who.token}` } });
    expect((await like(a, b.userId)).status).toBe(200);
    expect((await like(a, b.userId)).status).toBe(409);
    expect((await like(a, a.userId)).status).toBe(400);
    const v = (await (await fetch(`http://${base}/api/house/${b.userId}`)).json()) as { likes: number };
    expect(v.likes).toBe(1);
  });
});
