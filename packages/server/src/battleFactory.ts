import { matchMaker } from "colyseus";
import { randomUUID } from "node:crypto";
import type { BattleRoomOptions } from "./rooms/BattleRoom.js";

/**
 * Create a server-owned battle room and return one seat reservation per human
 * (in seat order). Only server code can create battle rooms.
 */
export async function createBattle(options: BattleRoomOptions): Promise<unknown[]> {
  const room = await matchMaker.createRoom("battle", options);
  const out: unknown[] = [];
  for (const seat of options.seats) {
    if (!seat.userId) continue;
    out.push(await matchMaker.reserveSeatFor(room, { userId: seat.userId, matchId: randomUUID() }));
  }
  return out;
}
