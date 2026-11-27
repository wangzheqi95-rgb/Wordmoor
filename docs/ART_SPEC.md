# Art spec

**Chosen style: A — 16-bit console-RPG pixel art with bold dark outlines.**
Everything original: no characters, palettes, tiles or UI lifted from existing games.

## Sizes (logical pixels)
| kind | size | notes |
|---|---|---|
| battle sprites (hero, rivals, monsters) | 64 × 64 | facing the camera / 3⁄4; frames in a horizontal strip |
| town characters | 32 × 32 | 4 directions × walk frames (later) |
| tiles, furniture | 16 px grid | furniture footprint = whole tiles (e.g. bed 32 × 16) |
| UI frames | 16 px grid | 9-slice later |

Code never assumes these sizes: the manifest declares `frameWidth/frameHeight` and scenes fit sprites
into a target box with integer scaling (`fitSprite`), so a different final size works too.

## Rules
- Transparent PNG (RGBA), no semi-transparent pixels except optional 50 % shadows.
- Nearest-neighbour only: no anti-aliasing, no smoothing, no sub-pixel art.
- Outline: 1 logical px, palette colour `0` (ink) for outer outline.
- Only the 32 colours below (`packages/client/src/art/palette.ts`).

## Palette (32)
| key | hex | name | key | hex | name |
|---|---|---|---|---|---|
| 0 | #1a1423 | ink | g | #4f9bd1 | sky |
| 1 | #3b2d4a | night purple | h | #a6dcef | frost |
| 2 | #6b5b7b | dusk mauve | i | #3e2a1f | dark oak |
| 3 | #a99bb5 | lilac grey | j | #6e4a2f | oak |
| 4 | #f2ecf7 | paper white | k | #a4714a | birch |
| 5 | #5c2b29 | dark rust | l | #d9a878 | sand |
| 6 | #a3412f | brick | m | #f3d2b0 | skin light |
| 7 | #e0703a | ember | n | #c08a68 | skin mid |
| 8 | #f5b453 | gold | o | #7a3f63 | plum |
| 9 | #fff1a8 | candle | p | #c25a8a | berry |
| a | #2c4a2e | pine | q | #f29bb8 | blossom |
| b | #4f7a3a | moss | r | #4a4a4a | slate |
| c | #8cb33f | leaf | s | #7d7d78 | stone |
| d | #c9e07a | sprout | t | #b8b5a8 | pebble |
| e | #1f3354 | deep sea | u | #3fa39a | teal |
| f | #2f5d8a | river blue | v | #9ee6c4 | mint |

## Swapping in real art
1. Put the source image in `art-source/` (any upscale, on a flat light-grey ≈ #d8d8d8 background).
2. Run the post-processor:
   `npm run art -- art-source/mossling.png --key mossling --kind battle --size 64`
   It removes the background, detects the logical pixel grid, downsamples nearest-neighbour,
   quantises to the palette, trims + centres into the target frame, writes the PNG under
   `packages/client/public/assets/...` and sets `"provided": true` in `manifest.json`.
3. Reload the game. No code changes.

## Style-A import (first real art, 2026-11-27)
Sources in `art-source/` (AI-generated, flat light-grey background):
`A-monsters-sheet-01.png` (1264×848, 3×2 monsters), `A-hero-poses-01.png` (1024×1024, 2×2 poses),
`A-battle-bg-moor-01.png` (1376×768, bottom UI band is cut off). Re-run with `npm run art:import`
(`packages/tools/src/importStyleA.ts`), which writes the game assets and marks them `provided` in the manifest.

- Monsters (64×64): `paperBat`, `grimoire`, `candleGhost`, `stoneGolem`, `quillOwl`, `waxCrab` — this is now the AI-battle
  roster (`MONSTER_KEYS` in shared).
- Hero (`hero`, 4-frame strip 256×64): frame 0 idle, 1 attack, 2 hurt, 3 victory. All four frames use one shared
  scale so the hero keeps the same size. `rival` = same strip with the cloak ramp recoloured to plum; the battle
  scene mirrors it for human opponents.
- Background (`bg_battle_moor`, 344×145): uses its **own 32-colour palette** (median cut). The shared sprite palette
  has no warm sky tones and flattened the sky; sprites still use the shared palette.

AI "pixel art" is not a clean integer upscale, so grid detection finds no grid; the pipeline then trims and
downsamples by majority vote (no blur, hard edges) to fit the frame. Expect slightly irregular pixel clusters
compared with hand-made pixel art.

Manifest keys in use: `hero`, `rival`, the six monsters above, `bg_battle_moor`, `hero_town`,
(`mossling`, `lanternWisp`, `thornBoar` remain as placeholder fallbacks)
`tile_grass`, `tile_floor`, `tile_wall`, `furn_straw_bed`, `furn_plank_table`, `furn_stool`, `furn_potted_fern`.
