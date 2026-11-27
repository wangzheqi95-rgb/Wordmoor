import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FRIEND_GIFT, type FriendWeeklyResponse } from "@lingo/shared";
import { startGameServer, type GameServer } from "../src/index.js";
import { countGoal } from "../src/goals.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";

let server: GameServer;
let base: string;
beforeAll(async () => {
  server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
  base = `http://localhost:${server.port}`;
});
afterAll(async () => { await server?.close(); });

async function guest() {
  return (await (await fetch(`${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()) as { userId: string; token: string };
}
const board = async (token: string) => (await (await fetch(`${base}/api/friends/weekly`, { headers: { authorization: `Bearer ${token}` } })).json()) as FriendWeeklyResponse;
async function gift(token: string, to: string) {
  const r = await fetch(`${base}/api/friends/gift`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ to }) });
  return { status: r.status, body: (await r.json()) as { error?: string; coins?: number } };
}
/** Make two users friends; optionally age the first account so it may send gifts. */
async function befriend(a: string, b: string, veteran = true) {
  const repo = server.context.repo;
  const [ua, ub] = [(await repo.getUser(a))!, (await repo.getUser(b))!];
  ua.social.friends.push(b); ub.social.friends.push(a);
  if (veteran) { ua.createdAt -= 10 * 86400000; ua.gamesPlayed = 20; }
  await repo.saveUser(ua); await repo.saveUser(ub);
}

describe("friends API", () => {
  it("weekly board ranks me and my friends by this week's correct answers", async () => {
    const [a, b, c] = [await guest(), await guest(), await guest()];
    await befriend(a.userId, b.userId);
    await befriend(a.userId, c.userId);
    const repo = server.context.repo;
    for (const [id, n] of [[b.userId, 12], [a.userId, 7]] as const) {
      const u = (await repo.getUser(id))!; countGoal(u, "correct", n); countGoal(u, "battle", 1); await repo.saveUser(u);
    }
    const r = await board(a.token);
    expect(r.rows.map((x) => x.id)).toEqual([b.userId, a.userId, c.userId]);
    expect(r.rows[0]).toMatchObject({ correct: 12, battles: 1, canGift: true });
    expect(r.rows.find((x) => x.me)?.canGift).toBe(false);
    expect(r.giftsLeft).toBe(FRIEND_GIFT.sendPerDay);
  });

  it("a gift pays the friend once per day; strangers and new accounts cannot gift", async () => {
    const [a, b, s] = [await guest(), await guest(), await guest()];
    await befriend(a.userId, b.userId);
    const before = (await server.context.repo.getUser(b.userId))!.coins;
    expect((await gift(a.token, s.userId)).body.error).toBe("not-friends");
    const ok = await gift(a.token, b.userId);
    expect(ok.status).toBe(200);
    expect((await server.context.repo.getUser(b.userId))!.coins).toBe(before + FRIEND_GIFT.coins);
    expect((await gift(a.token, b.userId)).body.error).toBe("sent-today");
    expect((await board(a.token)).giftsLeft).toBe(0);
    // b is a brand-new account: may not send yet
    expect((await gift(b.token, a.userId)).body.error).toBe("new-account");
    expect((await board(b.token)).giftBlocked).toBe("new-account");
  });

  it("needs sign-in", async () => {
    expect((await fetch(`${base}/api/friends/weekly`)).status).toBe(401);
  });
});

describe("offline adventure report", () => {
  it("adds this week's offline battles to the board, within limits", async () => {
    const g = await guest();
    const send = async (entries: unknown) => {
      const r = await fetch(`${base}/api/friends/offline`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${g.token}` }, body: JSON.stringify({ entries }) });
      return { status: r.status, body: (await r.json()) as { battles?: number; correct?: number } };
    };
    const now = Date.now();
    expect((await send("x")).status).toBe(400);
    const r = await send([{ at: now - 1000, correct: 7, rounds: 10 }, { at: now - 9 * 86400000, correct: 7, rounds: 10 }, { at: now, correct: 50, rounds: 50 }]);
    expect(r.body).toEqual({ battles: 2, correct: 7 + 12 });
    const me = (await board(g.token)).rows.find((x) => x.me)!;
    expect(me).toMatchObject({ correct: 19, battles: 2 });
  });
});
