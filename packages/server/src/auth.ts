import { createHash, randomBytes, randomUUID } from "node:crypto";
import { ELO, isNativeLang, newHouse, seasonAt, softReset, utcDayKey, type LearningLang, type NativeLang, type AgeGroup } from "@lingo/shared";
import type { Repository, UserRecord } from "./repo/types.js";

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const ADJ = ["Brave", "Swift", "Quiet", "Lucky", "Clever", "Bold", "Merry", "Wise"];
const NOUN = ["Fox", "Owl", "Wren", "Otter", "Lynx", "Heron", "Badger", "Hare"];

export function guestName(): string {
  const r = randomBytes(3);
  return `${ADJ[r[0] % ADJ.length]}${NOUN[r[1] % NOUN.length]}${100 + (r[2] % 900)}`;
}

/** `ageGroup` from the age check (child accounts are refused before this; see http.ts). Teens get stricter defaults. */
export async function createGuest(repo: Repository, native: unknown, ageGroup?: AgeGroup): Promise<{ user: UserRecord; token: string }> {
  const token = newToken();
  const now = Date.now();
  const user: UserRecord = {
    id: randomUUID(),
    name: guestName(),
    tokenHash: hashToken(token),
    native: isNativeLang(native) ? native : ("en" as NativeLang),
    createdAt: now,
    lastSeenAt: now,
    coins: 0,
    xp: 0,
    ratings: {},
    ratedGames: {},
    gamesPlayed: 0,
    bands: {},
    daily: { day: utcDayKey(now), earned: 0, earnedFromBots: 0, hadHumanWin: false },
    flags: { fastAnswers: 0, reviewed: false },
    house: newHouse(),
    social: { friends: [], requests: [], blocked: [], likesReceived: 0, likesGiven: { day: "", ids: [] } },
    settings: { chatFreeText: true, ...(ageGroup === "teen" ? { houseVisits: "friends" as const } : {}) },
    season: seasonAt(now),
  };
  await repo.createUser(user);
  return { user, token };
}

export async function userFromToken(repo: Repository, token: unknown): Promise<UserRecord | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) return null;
  const u = await repo.findUserByTokenHash(hashToken(token));
  // banned by a moderator: no online play until the ban ends
  return u && (u.flags.bannedUntil ?? 0) > Date.now() ? null : u;
}

/** Reset daily counters when the UTC day changes, and soft-reset ratings when a new season starts. */
export function rollDaily(u: UserRecord, now: number): UserRecord {
  const day = utcDayKey(now);
  if (u.daily.day !== day) u.daily = { day, earned: 0, earnedFromBots: 0, hadHumanWin: false };
  const season = seasonAt(now);
  if (u.season < season) {
    for (const lang of Object.keys(u.ratings) as LearningLang[]) u.ratings[lang] = softReset(u.ratings[lang]!);
    // Seasonal ladder participation restarts; provisional K stays based on lifetime games.
    u.seasonGames = {};
    u.season = season;
  }
  return u;
}

export function ratingOf(u: UserRecord, lang: keyof UserRecord["ratings"]): number {
  return u.ratings[lang] ?? ELO.initial;
}
