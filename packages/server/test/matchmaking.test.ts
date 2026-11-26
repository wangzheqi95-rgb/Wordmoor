import { describe, expect, it } from "vitest";
import { canPair, DEFAULT_QUEUE_CONFIG as C, MatchQueue, ratingWindow, type Ticket } from "../src/matchmaking.js";

let n = 0;
const tk = (p: Partial<Ticket>): Ticket => ({
  id: `t${++n}`, userId: `u${n}`, learning: "en", rating: 1000, band: "A1", joinedAt: 0, ...p,
});

describe("rating window", () => {
  it("widens over time up to a cap", () => {
    const t = tk({});
    expect(ratingWindow(t, 0, C)).toBe(C.baseWindow);
    expect(ratingWindow(t, 5000, C)).toBe(C.baseWindow + 5 * C.windowPerSec);
    expect(ratingWindow(t, 1e9, C)).toBe(C.maxWindow);
  });
});

describe("canPair", () => {
  it("requires same learning language, compatible CEFR band, and rating within both windows", () => {
    expect(canPair(tk({}), tk({ rating: 1050 }), 0, C)).toBe(true);
    expect(canPair(tk({}), tk({ learning: "ja" }), 0, C)).toBe(false);
    expect(canPair(tk({}), tk({ band: "B1" }), 0, C)).toBe(false);
    expect(canPair(tk({}), tk({ band: "A2" }), 0, C)).toBe(true);
    expect(canPair(tk({}), tk({ rating: 1300 }), 0, C)).toBe(false);
    expect(canPair(tk({}), tk({ rating: 1300 }), 6000, C)).toBe(true);
  });
  it("never pairs a user with themselves", () => {
    expect(canPair(tk({ userId: "same" }), tk({ userId: "same" }), 0, C)).toBe(false);
  });
  it("different native languages do not matter", () => {
    // native language is not part of the ticket at all: same prompt, own-language options
    expect(canPair(tk({}), tk({}), 0, C)).toBe(true);
  });
});

describe("MatchQueue", () => {
  it("pairs closest ratings, oldest first", () => {
    const q = new MatchQueue();
    const a = tk({ rating: 1000, joinedAt: 0 });
    const b = tk({ rating: 1090, joinedAt: 10 });
    const c = tk({ rating: 1010, joinedAt: 20 });
    [a, b, c].forEach((t) => q.add(t));
    const r = q.tick(100);
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0].map((t) => t.id)).toEqual([a.id, c.id]);
    expect(q.size).toBe(1);
  });
  it("falls back to a bot after botAfterMs", () => {
    const q = new MatchQueue();
    const a = tk({ joinedAt: 0 });
    q.add(a);
    expect(q.tick(C.botAfterMs - 1).bots).toHaveLength(0);
    const r = q.tick(C.botAfterMs);
    expect(r.bots.map((t) => t.id)).toEqual([a.id]);
    expect(q.size).toBe(0);
  });
  it("a far-apart pair matches once windows widen, before bot fallback", () => {
    const q = new MatchQueue();
    q.add(tk({ rating: 1000, joinedAt: 0 }));
    q.add(tk({ rating: 1250, joinedAt: 0 }));
    expect(q.tick(1000).pairs).toHaveLength(0);
    expect(q.tick(4000).pairs).toHaveLength(1);
  });
  it("one ticket per user", () => {
    const q = new MatchQueue();
    q.add(tk({ userId: "x" }));
    q.add(tk({ userId: "x" }));
    expect(q.size).toBe(1);
  });
});
