import { describe, expect, it } from "vitest";
import { bumpWeekly, FRIEND_GIFT, giftRefusal, giftsToday, rankWeekly, weekKey, weeklyNow } from "../src/index.js";

const DAY = 86400000;
describe("friends: weekly board and gifts", () => {
  it("ISO week keys", () => {
    expect(weekKey(Date.UTC(2026, 10, 28))).toBe("2026-W48"); // Saturday 28 Nov 2026
    expect(weekKey(Date.UTC(2026, 10, 23))).toBe("2026-W48"); // Monday
    expect(weekKey(Date.UTC(2026, 10, 22))).toBe("2026-W47"); // Sunday before
    expect(weekKey(Date.UTC(2021, 0, 3))).toBe("2020-W53");
    expect(weekKey(Date.UTC(2024, 11, 30))).toBe("2025-W01");
  });
  it("weekly numbers reset on a new week", () => {
    const now = Date.UTC(2026, 10, 28);
    let w = bumpWeekly(undefined, now, { correct: 5, battles: 1 });
    w = bumpWeekly(w, now, { correct: 3 });
    expect(weeklyNow(w, now)).toEqual({ correct: 8, battles: 1 });
    expect(weeklyNow(w, now + 7 * DAY)).toEqual({ correct: 0, battles: 0 });
    expect(bumpWeekly(w, now + 7 * DAY, { battles: 1 })).toMatchObject({ correct: 0, battles: 1 });
  });
  it("ranks by correct answers, then battles", () => {
    const r = rankWeekly([
      { id: "a", name: "A", me: false, correct: 5, battles: 9, canGift: true },
      { id: "b", name: "B", me: true, correct: 9, battles: 1, canGift: false },
      { id: "c", name: "C", me: false, correct: 5, battles: 10, canGift: true },
    ]);
    expect(r.map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
  it("gift rules: mutual friends, old enough account, daily limits", () => {
    const now = Date.UTC(2026, 10, 28), day = "2026-11-28";
    const giver = { id: "g", friends: ["r"], createdAt: now - 10 * DAY, gamesPlayed: 20, gifts: giftsToday(undefined, day) };
    const rec = { id: "r", friends: ["g"], gifts: giftsToday(undefined, day) };
    expect(giftRefusal(giver, rec, now)).toBeNull();
    expect(giftRefusal(giver, { ...rec, friends: [] }, now)).toBe("not-friends");
    expect(giftRefusal({ ...giver, createdAt: now - DAY }, rec, now)).toBe("new-account");
    expect(giftRefusal({ ...giver, gifts: { day, sentTo: ["x"], received: 0 } }, rec, now)).toBe("sent-today");
    expect(giftRefusal(giver, { ...rec, gifts: { day, sentTo: [], received: FRIEND_GIFT.receivePerDay } }, now)).toBe("receiver-full");
    expect(giftsToday({ day: "2026-11-27", sentTo: ["x"], received: 3 }, day)).toEqual({ day, sentTo: [], received: 0 });
  });
});

import { creditOffline, OFFLINE_WEEKLY } from "../src/index.js";
describe("offline adventure battles on the weekly board", () => {
  const now = Date.UTC(2026, 10, 28, 12), day = "2026-11-28";
  it("credits this week's battles, capped per battle", () => {
    const r = creditOffline(undefined, undefined, [{ at: now - 3600e3, correct: 8, rounds: 10 }, { at: now - 7200e3, correct: 99, rounds: 99 }], now, day);
    expect(r.battles).toBe(2);
    expect(r.correct).toBe(8 + OFFLINE_WEEKLY.maxCorrectPerBattle);
    expect(r.weekly).toMatchObject({ correct: 20, battles: 2 });
  });
  it("ignores last week, the future and junk; respects the daily caps", () => {
    const r = creditOffline(undefined, undefined, [
      { at: now - 8 * 86400e3, correct: 5, rounds: 10 }, { at: now + 86400e3, correct: 5, rounds: 10 }, { at: NaN, correct: 5, rounds: 10 },
      { at: now, correct: 5, rounds: 3 },
    ] as never, now, day);
    expect(r).toMatchObject({ battles: 1, correct: 3 });
    const full = creditOffline(undefined, { day, battles: OFFLINE_WEEKLY.maxBattlesPerDay, correct: 0 }, [{ at: now, correct: 5, rounds: 10 }], now, day);
    expect(full.battles).toBe(0);
    const near = creditOffline(undefined, { day, battles: 0, correct: OFFLINE_WEEKLY.maxCorrectPerDay - 2 }, [{ at: now, correct: 9, rounds: 10 }], now, day);
    expect(near.correct).toBe(2);
  });
});
