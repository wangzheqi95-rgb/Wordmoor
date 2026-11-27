import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GUESTBOOK, type GuestNote } from "@lingo/shared";
import { startGameServer, type GameServer } from "../src/index.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";

let server: GameServer;
let base: string;

beforeAll(async () => {
  server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
  base = `http://localhost:${server.port}`;
});
afterAll(async () => { await server?.close(); });

type Body = { error?: string; note?: GuestNote; notes?: GuestNote[]; visits?: string; friend?: boolean };
async function guest() {
  return (await (await fetch(`${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()) as { userId: string; token: string };
}
async function post(token: string, path: string, body: object) {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Body };
}
async function view(token: string | null, userId: string) {
  const r = await fetch(`${base}/api/house/${userId}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: (await r.json()) as Body };
}
async function befriend(a: string, b: string) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const u = (await server.context.repo.getUser(x))!;
    u.social.friends = [...u.social.friends, y];
    await server.context.repo.saveUser(u);
  }
}

describe("house message board & visit privacy", () => {
  it("anyone allowed in can leave a phrase or emote; free text only between friends, filtered", async () => {
    const [owner, stranger, friend] = [await guest(), await guest(), await guest()];
    await befriend(owner.userId, friend.userId);
    expect((await post(stranger.token, `/api/house/${owner.userId}/note`, { kind: "phrase", phrase: "hello" })).status).toBe(200);
    expect((await post(stranger.token, `/api/house/${owner.userId}/note`, { kind: "text", text: "hi there" })).body.error).toBe("friends-only");
    expect((await post(stranger.token, `/api/house/${owner.userId}/note`, { kind: "phrase", phrase: "nope" })).body.error).toBe("bad-note");
    expect((await post(friend.token, `/api/house/${owner.userId}/note`, { kind: "text", text: "nice room!" })).status).toBe(200);
    expect((await post(friend.token, `/api/house/${owner.userId}/note`, { kind: "text", text: "see www.example.com" })).body.error).toBe("url");
    expect((await post(owner.token, `/api/house/${owner.userId}/note`, { kind: "emote", emote: "smile" })).body.error).toBe("own-house");
    const v = await view(stranger.token, owner.userId);
    expect(v.body.notes!.map((n) => n.text ?? n.phrase)).toEqual(["nice room!", "hello"]);
    expect(v.body.friend).toBe(false);
  });

  it("limits notes per visitor per day; the owner can delete notes", async () => {
    const [owner, v] = [await guest(), await guest()];
    for (let i = 0; i < GUESTBOOK.perVisitorPerDay; i++) expect((await post(v.token, `/api/house/${owner.userId}/note`, { kind: "emote", emote: "heart" })).status).toBe(200);
    expect((await post(v.token, `/api/house/${owner.userId}/note`, { kind: "emote", emote: "heart" })).body.error).toBe("rate-limited");
    const id = (await view(owner.token, owner.userId)).body.notes![0].id;
    const d = await post(owner.token, "/api/house/note/delete", { id });
    expect(d.body.notes!.some((n) => n.id === id)).toBe(false);
    expect((await post(v.token, "/api/house/note/delete", { id: "x" })).body.error).toBe("not-found"); // only your own board
  });

  it("friends-only and closed houses refuse other visitors and their notes; blocked visitors too", async () => {
    const [owner, friend, stranger] = [await guest(), await guest(), await guest()];
    await befriend(owner.userId, friend.userId);
    await post(owner.token, "/api/settings", { houseVisits: "friends" });
    expect((await view(owner.token, owner.userId)).body.visits).toBe("friends");
    expect((await view(stranger.token, owner.userId)).status).toBe(403);
    expect((await view(null, owner.userId)).status).toBe(403);
    expect((await view(friend.token, owner.userId)).status).toBe(200);
    expect((await post(stranger.token, `/api/house/${owner.userId}/note`, { kind: "phrase", phrase: "hello" })).body.error).toBe("private");
    await post(owner.token, "/api/settings", { houseVisits: "nobody" });
    expect((await view(friend.token, owner.userId)).status).toBe(403);
    expect((await view(owner.token, owner.userId)).status).toBe(200);
    await post(owner.token, "/api/settings", { houseVisits: "everyone" });
    const o = (await server.context.repo.getUser(owner.userId))!;
    o.social.blocked = [stranger.userId];
    await server.context.repo.saveUser(o);
    expect((await view(stranger.token, owner.userId)).status).toBe(403);
  });
});

describe("age check on the server (design doc §16)", () => {
  const make = (ageGroup?: string) => fetch(`${base}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native: "en", ...(ageGroup ? { ageGroup } : {}) }) });
  it("refuses child accounts (offline until a parent agrees); teens start with friends-only house visits", async () => {
    const child = await make("child");
    expect(child.status).toBe(403);
    expect(((await child.json()) as { error: string }).error).toBe("parent-consent-required");
    const teen = (await (await make("teen")).json()) as { userId: string };
    expect((await server.context.repo.getUser(teen.userId))!.settings.houseVisits).toBe("friends");
    const adult = (await (await make("adult")).json()) as { userId: string };
    expect((await server.context.repo.getUser(adult.userId))!.settings.houseVisits).toBeUndefined();
  });
});
