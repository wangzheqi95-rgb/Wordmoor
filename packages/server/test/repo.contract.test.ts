import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createGuest, hashToken } from "../src/auth.js";
import { LocalJsonRepository } from "../src/repo/jsonRepo.js";
import type { Repository } from "../src/repo/types.js";
import { pgliteRepo } from "./pglite.js";

const impls: [string, () => Promise<Repository>][] = [
  ["LocalJsonRepository", async () => new LocalJsonRepository(null)],
  ["PostgresRepository (PGlite)", async () => (await pgliteRepo()).repo],
];

describe.each(impls)("repository contract: %s", (_name, make) => {
  it("creates, finds by token, round-trips every field", async () => {
    const repo = await make();
    const { user, token } = await createGuest(repo, "ja");
    expect((await repo.findUserByTokenHash(hashToken(token)))!.id).toBe(user.id);
    expect(await repo.findUserByTokenHash("nope")).toBeNull();
    expect(await repo.getUser("not-a-uuid")).toBeNull();
    const u = (await repo.getUser(user.id))!;
    expect(u.native).toBe("ja");
    u.coins = 1234; u.xp = 99; u.gamesPlayed = 3;
    u.ratings = { en: 1111, ja: 900 }; u.bands = { en: "A2" }; u.ratedGames = { en: 4 }; u.seasonGames = { en: 2 };
    u.daily = { day: "2026-11-27", earned: 55, earnedFromBots: 10, hadHumanWin: true };
    u.house = { tier: "wooden", items: [{ uid: "i1", itemId: "stool", at: { x: 1, y: 2 } }] };
    u.social.friends = ["f1"]; u.social.likesReceived = 7;
    u.flags.fastAnswers = 2; u.flags.mutedUntil = 123;
    u.settings.chatFreeText = false;
    u.bandsSetAt = { en: 1234567 };
    await repo.saveUser(u);
    const back = (await repo.getUser(user.id))!;
    expect(back).toEqual(u);
    await repo.close();
  });

  it("rejects saving unknown users", async () => {
    const repo = await make();
    const { user } = await createGuest(repo, "en");
    await expect(repo.saveUser({ ...user, id: randomUUID() })).rejects.toThrow();
    await repo.close();
  });

  it("counts recent matches between two players and builds a seasonal ladder", async () => {
    const repo = await make();
    const a = (await createGuest(repo, "en")).user, b = (await createGuest(repo, "es")).user, c = (await createGuest(repo, "ja")).user;
    const now = Date.now();
    const m = (at: number, p: [string | null, string | null]) => repo.addMatch({
      id: randomUUID(), at, learning: "en", players: p, winner: 0, reason: "hp", rounds: 6, ratingAfter: [1020, 980], coins: [50, 15],
    });
    await m(now - 1000, [a.id, b.id]);
    await m(now - 2000, [b.id, a.id]);
    await m(now - 3 * 86_400_000, [a.id, b.id]);
    await m(now, [a.id, null]);
    expect(await repo.countMatchesBetween(a.id, b.id, now - 86_400_000)).toBe(2);
    expect(await repo.countMatchesBetween(a.id, c.id, 0)).toBe(0);
    for (const [u, r, games] of [[a, 1300, 1], [b, 1100, 2], [c, 1500, 0]] as const) {
      const x = (await repo.getUser(u.id))!;
      x.ratings.en = r; x.seasonGames = { en: games }; x.season = 5;
      await repo.saveUser(x);
    }
    const lb = await repo.leaderboard("en", 10, 5);
    expect(lb.map((r) => r.rating)).toEqual([1300, 1100]); // c has no games this season
    expect(await repo.leaderboard("en", 10, 6)).toEqual([]);
    const flagged = (await repo.getUser(a.id))!;
    flagged.flags.underReview = true;
    await repo.saveUser(flagged);
    expect((await repo.leaderboard("en", 10, 5)).map((r) => r.rating)).toEqual([1100]); // under review: hidden
    await repo.close();
  });
});
