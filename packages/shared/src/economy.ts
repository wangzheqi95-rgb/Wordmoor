/**
 * Housing + furniture economy (design constants; shop endpoints come in a
 * later milestone). Coins are earned only from battles/bonuses and spent here.
 * There is deliberately NO player-to-player trading or coin gifting.
 */
import { createRng, seedFromString, shuffle } from "./rng.js";

export interface HouseTier {
  id: "hut" | "wooden" | "stone" | "manor";
  price: number;
  /** Account level required to buy. */
  minLevel: number;
  /** Interior grid in 16px tiles. */
  grid: { w: number; h: number };
}

export const HOUSE_TIERS: readonly HouseTier[] = [
  { id: "hut", price: 0, minLevel: 1, grid: { w: 8, h: 6 } },
  { id: "wooden", price: 2000, minLevel: 5, grid: { w: 12, h: 8 } },
  { id: "stone", price: 8000, minLevel: 12, grid: { w: 16, h: 10 } },
  { id: "manor", price: 25000, minLevel: 25, grid: { w: 22, h: 14 } },
];

export type Rarity = "common" | "rare" | "limited";

export interface FurnitureItem {
  id: string;
  price: number;
  rarity: Rarity;
  /** Footprint in 16px tiles. */
  size: { w: number; h: number };
  /** Permanent catalogue item, or only in the daily rotation. */
  permanent: boolean;
  minLevel: number;
  /** Earned in the adventure only: never in the shop, sells back for 0 (design doc §10.1). */
  rewardOnly?: boolean;
}

export const FURNITURE: readonly FurnitureItem[] = [
  { id: "stool", price: 100, rarity: "common", size: { w: 1, h: 1 }, permanent: true, minLevel: 1 },
  { id: "plank_table", price: 250, rarity: "common", size: { w: 2, h: 1 }, permanent: true, minLevel: 1 },
  { id: "straw_bed", price: 300, rarity: "common", size: { w: 2, h: 1 }, permanent: true, minLevel: 1 },
  { id: "candle_stand", price: 150, rarity: "common", size: { w: 1, h: 1 }, permanent: true, minLevel: 1 },
  { id: "bookshelf", price: 600, rarity: "common", size: { w: 2, h: 1 }, permanent: true, minLevel: 3 },
  { id: "woven_rug", price: 450, rarity: "common", size: { w: 3, h: 2 }, permanent: true, minLevel: 2 },
  { id: "potted_fern", price: 200, rarity: "common", size: { w: 1, h: 1 }, permanent: true, minLevel: 1 },
  { id: "stone_hearth", price: 1500, rarity: "rare", size: { w: 2, h: 1 }, permanent: false, minLevel: 6 },
  { id: "map_table", price: 1200, rarity: "rare", size: { w: 2, h: 2 }, permanent: false, minLevel: 6 },
  { id: "knight_armour_stand", price: 1800, rarity: "rare", size: { w: 1, h: 1 }, permanent: false, minLevel: 8 },
  { id: "crystal_lamp", price: 900, rarity: "rare", size: { w: 1, h: 1 }, permanent: false, minLevel: 4 },
  { id: "moon_banner", price: 3000, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 10 },
  { id: "dragon_egg_display", price: 3000, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 15 },
  // chapter rewards (design doc §5.2.2: a themed piece of furniture at the end of each chapter)
  { id: "harvest_basket", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
  { id: "school_bell", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
  { id: "travel_trunk", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
  { id: "weather_vane", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
  { id: "ship_wheel", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
  { id: "hot_spring_bucket", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
  { id: "teacup_lamp", price: 0, rarity: "limited", size: { w: 1, h: 1 }, permanent: false, minLevel: 1, rewardOnly: true },
];

export const SHOP = {
  /** Fraction of the purchase price returned when selling an item back. */
  sellBackRate: 0.3,
  /** How many non-permanent items appear in the daily rotation. */
  dailyRotationSize: 3,
  allowTrading: false,
  allowGifting: false,
};

export function sellBackPrice(item: FurnitureItem): number {
  if (item.rewardOnly) return 0;
  return Math.floor(item.price * SHOP.sellBackRate);
}

/** Deterministic daily rotation (same for every player on a given UTC day). */
export function dailyRotation(utcDay: string): FurnitureItem[] {
  const rng = createRng(seedFromString(`shop:${utcDay}`));
  return shuffle(rng, FURNITURE.filter((f) => !f.permanent && !f.rewardOnly)).slice(0, SHOP.dailyRotationSize);
}

export function canBuyHouse(tier: HouseTier, coins: number, level: number): boolean {
  return coins >= tier.price && level >= tier.minLevel;
}
