/**
 * AI-battle monster roster (style-A art, see docs/ART_SPEC.md). Sprite keys match
 * packages/client/public/assets/manifest.json; names are i18n keys "monster.<key>".
 */
export const MONSTER_KEYS = ["paperBat", "grimoire", "candleGhost", "stoneGolem", "quillOwl", "waxCrab"] as const;
export type MonsterKey = (typeof MONSTER_KEYS)[number];
