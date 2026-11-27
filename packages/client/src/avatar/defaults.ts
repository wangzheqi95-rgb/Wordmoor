import { RAMPS, type AvatarConfig, type ColorChannel } from "@lingo/shared";
import { PLACEHOLDER_PARTS } from "./placeholderParts";

/** The look new players start from (parts with real art first). */
export function defaultAvatar(): AvatarConfig {
  return { hair: "bob", eyes: "round", top: "tunic", bottom: "trousers", shoes: "boots", accessory: "none", colors: { skin: 1, hair: 1, top: 0, bottom: 0, shoes: 0, accessory: 0 } };
}

export function randomAvatar(rand: () => number = Math.random): AvatarConfig {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  return {
    hair: pick(PLACEHOLDER_PARTS.hair), eyes: pick(PLACEHOLDER_PARTS.eyes), top: pick(PLACEHOLDER_PARTS.top), bottom: pick(PLACEHOLDER_PARTS.bottom),
    shoes: pick(PLACEHOLDER_PARTS.shoes), accessory: "none",
    colors: Object.fromEntries((Object.keys(RAMPS) as ColorChannel[]).map((c) => [c, Math.floor(rand() * RAMPS[c].length)])) as AvatarConfig["colors"],
  };
}
