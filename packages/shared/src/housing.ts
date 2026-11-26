/**
 * House + furniture ownership rules (pure). The server applies these to the
 * stored player record; the client uses them only for previews.
 */
import { canBuyHouse, dailyRotation, FURNITURE, HOUSE_TIERS, sellBackPrice, type FurnitureItem, type HouseTier } from "./economy.js";

export interface OwnedItem {
  uid: string;
  itemId: string;
  /** Grid position of the item's top-left tile, or null when in storage. */
  at: { x: number; y: number } | null;
}

export interface HouseState {
  tier: HouseTier["id"];
  items: OwnedItem[];
}

export const MAX_OWNED_ITEMS = 200;

export function newHouse(): HouseState {
  return { tier: "hut", items: [] };
}

export function tierOf(h: HouseState): HouseTier {
  return HOUSE_TIERS.find((t) => t.id === h.tier) ?? HOUSE_TIERS[0];
}

export function itemById(id: string): FurnitureItem | undefined {
  return FURNITURE.find((f) => f.id === id);
}

export type ShopError =
  | "unknown-item" | "not-in-shop" | "level-too-low" | "not-enough-coins" | "inventory-full"
  | "unknown-tier" | "not-an-upgrade" | "unknown-uid" | "out-of-bounds" | "overlap";

export type Result<T> = { ok: true; value: T } | { ok: false; error: ShopError };

interface Wallet {
  coins: number;
  level: number;
}

/** Items buyable today: the permanent catalogue + the daily rotation. */
export function shopToday(utcDay: string): FurnitureItem[] {
  return [...FURNITURE.filter((f) => f.permanent), ...dailyRotation(utcDay)];
}

export function buyItem(h: HouseState, w: Wallet, itemId: string, utcDay: string, uid: string): Result<{ house: HouseState; coins: number }> {
  const item = itemById(itemId);
  if (!item) return { ok: false, error: "unknown-item" };
  if (!shopToday(utcDay).some((f) => f.id === itemId)) return { ok: false, error: "not-in-shop" };
  if (w.level < item.minLevel) return { ok: false, error: "level-too-low" };
  if (w.coins < item.price) return { ok: false, error: "not-enough-coins" };
  if (h.items.length >= MAX_OWNED_ITEMS) return { ok: false, error: "inventory-full" };
  return { ok: true, value: { house: { ...h, items: [...h.items, { uid, itemId, at: null }] }, coins: w.coins - item.price } };
}

export function sellItem(h: HouseState, w: Wallet, uid: string): Result<{ house: HouseState; coins: number; refund: number }> {
  const owned = h.items.find((i) => i.uid === uid);
  const item = owned && itemById(owned.itemId);
  if (!owned || !item) return { ok: false, error: "unknown-uid" };
  const refund = sellBackPrice(item);
  return { ok: true, value: { house: { ...h, items: h.items.filter((i) => i.uid !== uid) }, coins: w.coins + refund, refund } };
}

export function upgradeHouse(h: HouseState, w: Wallet, tierId: string): Result<{ house: HouseState; coins: number }> {
  const target = HOUSE_TIERS.find((t) => t.id === tierId);
  if (!target) return { ok: false, error: "unknown-tier" };
  if (HOUSE_TIERS.indexOf(target) <= HOUSE_TIERS.indexOf(tierOf(h))) return { ok: false, error: "not-an-upgrade" };
  if (w.level < target.minLevel) return { ok: false, error: "level-too-low" };
  if (!canBuyHouse(target, w.coins, w.level)) return { ok: false, error: "not-enough-coins" };
  return { ok: true, value: { house: { ...h, tier: target.id }, coins: w.coins - target.price } };
}

function rect(o: OwnedItem): { x: number; y: number; w: number; h: number } | null {
  const it = itemById(o.itemId);
  if (!it || !o.at) return null;
  return { x: o.at.x, y: o.at.y, w: it.size.w, h: it.size.h };
}

/** Place (or with at=null, store) an owned item. Checks grid bounds and overlaps. */
export function placeItem(h: HouseState, uid: string, at: { x: number; y: number } | null): Result<HouseState> {
  const owned = h.items.find((i) => i.uid === uid);
  if (!owned) return { ok: false, error: "unknown-uid" };
  const moved = { ...owned, at };
  if (at) {
    const r = rect(moved)!;
    const g = tierOf(h).grid;
    if (!Number.isInteger(at.x) || !Number.isInteger(at.y) || r.x < 0 || r.y < 0 || r.x + r.w > g.w || r.y + r.h > g.h) {
      return { ok: false, error: "out-of-bounds" };
    }
    for (const other of h.items) {
      if (other.uid === uid) continue;
      const o = rect(other);
      if (o && r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h) return { ok: false, error: "overlap" };
    }
  }
  return { ok: true, value: { ...h, items: h.items.map((i) => (i.uid === uid ? moved : i)) } };
}
