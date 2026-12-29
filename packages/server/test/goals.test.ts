import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DAILY_GOALS, itemById, sellBackPrice, shopToday, utcDayKey, type DailyGoalsState, type ProfileResponse } from "@lingo/shared";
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
async function post(token: string, path: string, body: object) {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as { error?: string; coins?: number; streak?: number; goals?: DailyGoalsState } };
}
/** Give the user a known set of goals for today. */
async function setGoals(userId: string, kinds: ("battle" | "correct" | "review" | "town")[]) {
  const u = (await server.context.repo.getUser(userId))!;
  const target = { battle: 1, correct: 15, review: 5, town: 1 } as const;
  u.goals = { day: utcDayKey(Date.now()), streak: 0, streakDay: "", goals: kinds.map((kind) => ({ kind, target: target[kind], progress: 0, claimed: false })) };
  await server.context.repo.saveUser(u);
}

describe("daily goals API", () => {
  it("profile lists today's 3 goals", async () => {
    const g = await guest();
    const me = (await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).json()) as ProfileResponse;
    expect(me.goals?.day).toBe(utcDayKey(Date.now()));
    expect(me.goals?.goals).toHaveLength(3);
  });

  it("review is reported by the client (validated), then claimed once for coins outside the battle cap", async () => {
    const g = await guest();
    await setGoals(g.userId, ["battle", "review", "town"]);
    expect((await post(g.token, "/api/goals/progress", { kind: "battle", n: 1 })).status).toBe(400); // only review is client-reported
    expect((await post(g.token, "/api/goals/progress", { kind: "review", n: 999 })).status).toBe(400);
    expect((await post(g.token, "/api/goals/claim", { index: 1 })).body.error).toBe("not-done");
    const p = await post(g.token, "/api/goals/progress", { kind: "review", n: 5 });
    expect(p.body.goals!.goals[1]).toMatchObject({ progress: 5, target: 5 });
    const before = (await server.context.repo.getUser(g.userId))!.coins;
    const c = await post(g.token, "/api/goals/claim", { index: 1 });
    expect(c.status).toBe(200);
    expect(c.body.coins).toBe(before + DAILY_GOALS.coins);
    expect(c.body.streak).toBe(1);
    expect((await post(g.token, "/api/goals/claim", { index: 1 })).body.error).toBe("claimed");
    expect((await server.context.repo.getUser(g.userId))!.daily.earned).toBe(0); // not counted in the battle cap
  });

  it("liking a house counts as a town interaction", async () => {
    const [a, b] = [await guest(), await guest()];
    await setGoals(a.userId, ["battle", "correct", "town"]);
    expect((await post(a.token, `/api/house/${b.userId}/like`, {})).status).toBe(200);
    expect((await server.context.repo.getUser(a.userId))!.goals!.goals[2].progress).toBe(1);
  });

  it("countGoal rolls to a new day before counting", async () => {
    const g = await guest();
    const u = (await server.context.repo.getUser(g.userId))!;
    u.goals = { day: "2000-01-01", streak: 3, streakDay: "1999-12-31", goals: [] };
    countGoal(u, "battle", 1);
    expect(u.goals!.day).toBe(utcDayKey(Date.now()));
    expect(u.goals!.streak).toBe(0); // the streak broke long ago
  });
});

describe("adventure clears (design doc §10.2 first-clear rewards)", () => {
  it("pays the first clear once, keeps the best stars, refuses unknown stages", async () => {
    const g = await guest();
    const clear = (id: string, stars: number, fast?: number) => post(g.token, "/api/adventure/clear", { id, lang: "en", stars, ...(fast !== undefined ? { fast } : {}) }) as Promise<{ status: number; body: { earned?: number; fastCoins?: number; coins?: number; stars?: Record<string, number>; error?: string } }>;
    expect((await clear("9-9", 3)).body.error).toBe("bad-request");
    expect((await clear("1-1", 4)).body.error).toBe("bad-request");
    expect((await clear("1-1", 1)).body.earned).toBe(50);
    const again = await clear("1-1", 3);
    expect(again.body.earned).toBe(0);
    expect(again.body.stars!["1-1"]).toBe(3);
    expect((await clear("1-1", 2)).body.stars!["1-1"]).toBe(3);
    // quick answers pay on replays too, up to the daily cap; a count past the longest battle is refused
    expect((await clear("1-1", 3, 99)).body.error).toBe("bad-request");
    const quick = await clear("1-1", 3, 5);
    expect(quick.body).toMatchObject({ earned: 0, fastCoins: 10 });
    let paid = 10;
    for (let i = 0; i < 10; i++) paid += (await clear("1-1", 3, 13)).body.fastCoins ?? 0;
    expect(paid).toBe(60);
    // unlock order is enforced: 1-3 before 1-2, or the boss before 1-6, is refused
    const early = await clear("1-3", 3);
    expect(early.status).toBe(409);
    expect(early.body.error).toBe("locked");
    expect((await clear("ch1-boss", 3)).body.error).toBe("locked");
    expect((await clear("ch2-boss", 3)).body.error).toBe("locked");
    for (const id of ["1-2", "1-3", "1-4", "1-5", "1-6"]) expect((await clear(id, 2)).body.earned).toBe(50);
    expect((await clear("ch1-boss", 3)).body.earned).toBe(200);
    // the chapter's furniture comes with the first boss clear only; it is never sold in the shop and sells for 0
    const owned = (await server.context.repo.getUser(g.userId))!.house.items.filter((i) => i.itemId === "harvest_basket");
    expect(owned).toHaveLength(1);
    await clear("ch1-boss", 3);
    expect((await server.context.repo.getUser(g.userId))!.house.items.filter((i) => i.itemId === "harvest_basket")).toHaveLength(1);
    expect(shopToday("2026-11-28").some((f) => f.id === "harvest_basket")).toBe(false);
    expect(sellBackPrice(itemById("harvest_basket")!)).toBe(0);
    const me = (await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${g.token}` } })).json()) as ProfileResponse;
    expect(me.adventure?.en?.["ch1-boss"]).toBe(3);
    expect(me.coins).toBe(50 * 6 + 200 + 60); // first clears + the quick-answer cap paid above
  });
});

describe("review sync (spaced repetition, spec 12/26)", () => {
  it("keeps per word the copy answered last and hands other devices what changed", async () => {
    const g = await guest();
    type R = { status: number; body: { items?: { entryId: string; lr?: number; u: number }[]; now?: number; error?: string } };
    const sync = (body: object) => post(g.token, "/api/review/sync", body) as Promise<R>;
    const item = (id: string, lr: number) => ({ entryId: id, dueAt: lr + 86_400_000, lapses: 0, lastSeenAt: lr, s: 2.3, d: 5, reps: 1, st: 2, lr });
    expect((await sync({ lang: "xx", since: 0, items: [], log: [] })).body.error).toBe("bad-request");
    expect((await sync({ lang: "en", since: 0, items: [{ nope: 1 }], log: [] })).body.error).toBe("bad-request");
    const a = await sync({ lang: "en", since: 0, items: [item("en:cat:noun", 1000), item("en:dog:noun", 1000)], log: [{ id: "en:cat:noun", t: 1000, g: "good", ms: 2100 }] });
    expect(a.body.items!.map((i) => i.entryId).sort()).toEqual(["en:cat:noun", "en:dog:noun"]);
    // an older copy from another device does not win; a newer one does
    const b = await sync({ lang: "en", since: a.body.now!, items: [item("en:cat:noun", 500), item("en:dog:noun", 5000)], log: [] });
    expect(b.body.items!.map((i) => i.entryId)).toEqual(["en:dog:noun"]);
    const all = await sync({ lang: "en", since: 0, items: [], log: [] });
    expect(all.body.items!.find((i) => i.entryId === "en:cat:noun")!.lr).toBe(1000);
    expect(all.body.items!.find((i) => i.entryId === "en:dog:noun")!.lr).toBe(5000);
  });
});
