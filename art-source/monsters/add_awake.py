"""Append the "awake" frame (art line, 2026-12) to chapter 1 monster strips in packages/client/public/assets/monstersC.

Frame 3 of a monster strip is the awake look shown when the player wins (the monster gets its name back).
The native awake art is cropped to its pixels, scaled x3 nearest (same pixel size as the other frames), and placed
with its feet centre (bottom row) on the idle frame's feet centre, bottom-aligned. Strips that already have 4 frames
are left alone. Run: python3 art-source/monsters/add_awake.py
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "packages/client/public/assets"
SRC = Path(__file__).resolve().parent / "awake"
NAMES = {"breadBun": "ch1_bread_bun", "teapotSprite": "ch1_teapot_sprite", "appleCaterpillar": "ch1_apple_worm",
         "bentoMimic": "ch1_bento_box", "milkToastBunny": "ch1_milk_toast_bunny"}

def feet_cx(img):
    a = img.getchannel("A"); bb = a.getbbox(); y = bb[3] - 1
    xs = [x for x in range(img.width) if a.getpixel((x, y))]
    return (xs[0] + xs[-1] + 1) / 2

manifest = json.loads((ASSETS / "manifest.json").read_text())
frames = {m["id"]: m for m in manifest["monstersC"]}
for mid, src in NAMES.items():
    path = ASSETS / "monstersC" / f"{mid}.png"
    strip = Image.open(path).convert("RGBA"); fw, fh = frames[mid]["frameWidth"], frames[mid]["frameHeight"]
    if strip.width // fw >= 4:
        print(mid, "already has 4 frames"); continue
    idle = strip.crop((0, 0, fw, fh))
    aw = Image.open(SRC / f"{src}-awake-native.png").convert("RGBA"); aw = aw.crop(aw.getchannel("A").getbbox())
    aw = aw.resize((aw.width * 3, aw.height * 3), Image.NEAREST)
    x = round(feet_cx(idle) - feet_cx(aw)); x = max(0, min(fw - aw.width, x)); y = fh - aw.height
    assert aw.width <= fw and y >= 0, (mid, aw.size, fw, fh)
    out = Image.new("RGBA", (fw * 4, fh), (0, 0, 0, 0)); out.paste(strip, (0, 0)); out.paste(aw, (fw * 3 + x, y), aw)
    out.save(path); print(mid, "awake frame added at", x, y, aw.size)
