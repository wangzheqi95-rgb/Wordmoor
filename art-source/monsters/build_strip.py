"""Build a monster strip (idle, attack, hurt, awake) from native art: python3 art-source/monsters/build_strip.py <id>.

Native frames sit side by side on one canvas, split by fully transparent columns, feet on the bottom row; the awake
frame is awake/<src>-awake-native.png. Each frame is scaled x3 nearest and put in a cell as wide as the widest,
feet centre on the cell centre, bottom-aligned. Writes packages/client/public/assets/monstersC/<id>.png and its
frame size in the manifest.
"""
import json, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
SRC = {"jamCrow": "ch1_jam_crow", "breadBearChef": "ch1_boss_bread_bear_chef", "appleCaterpillar": "ch1_apple_worm", "breadBun": "ch1_bread_bun", "pencilBird": "ch2_pencil_bird", "chalkSprite": "ch2_chalk_sprite", "schoolbagMimic": "ch2_satchel_mimic", "eraserSlime": "ch2_eraser_slime", "abacusCrab": "ch2_abacus_crab", "bellGolem": "ch2_bell_golem", "clockkeeper": "ch2_boss_clock_guard", "ticketMoth": "ch3_ticket_moth", "mapScroll": "ch3_map_scroll", "bridgeTurtle": "ch3_bridge_turtle", "coinPurse": "ch3_wallet_monster", "lampSprite": "ch3_lamp_sprite", "busSnail": "ch3_rail_snail", "stationmaster": "ch3_boss_snail_master", "rainCloud": "ch4_rain_cloud", "sunflowerImp": "ch4_sunflower_imp", "snowBunny": "ch4_snow_rabbit", "leafFox": "ch4_leaf_fox", "thunderDrum": "ch4_thunder_drum", "frostOwl": "ch4_frost_owl", "seasonKeeper": "ch4_boss_workshop_master", "hermitCrab": "ch5_hermit_crab", "seagull": "ch5_seagull", "fluffPack": "ch5_fluff_pack", "tugHippo": "ch5_tug_hippo", "bottleSprite": "ch5_bottle_sprite", "otterRanch": "ch5_otter_ranch", "fogCaptain": "ch5_boss_fog_captain", "bubbleFrog": "ch6_bubble_frog", "herbSprite": "ch6_herb_sprite", "bandageMummy": "ch6_bandage_mummy", "steamTurtle": "ch6_steam_turtle", "pillBee": "ch6_pill_bee", "thermoCrane": "ch6_thermo_crane", "capybaraSage": "ch6_boss_capybara_sage", "teacupCat": "ch7_teacup_cat", "sockSnake": "ch7_sock_snake", "soapGhost": "ch7_soap_ghost"}
# flying monsters: no feet, so the frame is centred on its whole width (art thread: anchor on the picture's bottom edge)
FLY = {"ticketMoth"}
# feet centre per frame (native px from the frame's left edge) where the bottom row also holds a staff or prop tip
FEET = {"breadBearChef": [29.5, 57.5, 29, 33.5], "seasonKeeper": [46, 120, 46, 47], "fluffPack": [47, 43, 50, 46], "tugHippo": [33.5, 24, 31.5, 38.5], "otterRanch": [25.5, 30, 33.5, 20.5], "fogCaptain": [27, 40, 31, 26], "bubbleFrog": [31, 49.5, 28, 35.5], "herbSprite": [19.5, 42, 23.5, 23.5], "bandageMummy": [19, 49.5, 32, 29.5], "steamTurtle": [44.5, 64.5, 44.5, 64.5], "pillBee": [28, 36, 31, 32], "thermoCrane": [28, 41, 20, 40], "capybaraSage": [33, 48, 33, 34], "teacupCat": [25, 28, 27.5, 27], "sockSnake": [30, 33, 30, 33], "soapGhost": [26, 32, 31, 28]}

def split(img):
    a = img.getchannel("A"); cols = [any(a.getpixel((x, y)) for y in range(img.height)) for x in range(img.width)]
    out, start = [], None
    for x, c in enumerate(cols + [False]):
        if c and start is None: start = x
        if not c and start is not None: out.append(img.crop((start, 0, x, img.height))); start = None
    return out

def feet_cx(img):
    a = img.getchannel("A"); bb = a.getbbox(); y = bb[3] - 1
    xs = [x for x in range(img.width) if a.getpixel((x, y))]
    return (xs[0] + xs[-1] + 1) / 2

mid = sys.argv[1]; src = SRC[mid]
frames = split(Image.open(HERE / f"{src}-native.png").convert("RGBA"))
assert len(frames) == 3, f"expected 3 frames, got {len(frames)}"
aw = Image.open(HERE / "awake" / f"{src}-awake-native.png").convert("RGBA"); frames.append(aw.crop(aw.getchannel("A").getbbox()))
aw_left = aw.getchannel("A").getbbox()[0]
frames = [f.crop((0, 0, f.width, f.getchannel("A").getbbox()[3])) for f in frames]  # feet on the bottom row
frames = [f.resize((f.width * 3, f.height * 3), Image.NEAREST) for f in frames]
def centre(k, f):
    if mid in FEET: return (FEET[mid][k] - (aw_left if k == 3 else 0) + 0.5) * 3
    return f.width / 2 if mid in FLY else feet_cx(f)
cxs = [centre(k, f) for k, f in enumerate(frames)]
fh = max(f.height for f in frames)
# wide enough that every frame's feet can sit on the cell centre (a lopsided attack frame widens the cell)
fw = max(f.width for f in frames) if mid not in FEET else max(round(2 * max(c, f.width - c)) for c, f in zip(cxs, frames))
fw += fw % 2
strip = Image.new("RGBA", (fw * 4, fh), (0, 0, 0, 0))
for k, f in enumerate(frames):
    x = round(fw / 2 - cxs[k]); x = max(0, min(fw - f.width, x))
    strip.paste(f, (k * fw + x, fh - f.height), f)
out = ROOT / "packages/client/public/assets/monstersC" / f"{mid}.png"
strip.save(out)
mp = ROOT / "packages/client/public/assets/manifest.json"; m = json.loads(mp.read_text())
if not any(e["id"] == mid for e in m["monstersC"]): m["monstersC"].append({"id": mid, "file": f"monstersC/{mid}.png"})
for e in m["monstersC"]:
    if e["id"] == mid: e["frameWidth"], e["frameHeight"] = fw, fh
mp.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n")
print(mid, "frames", [f.size for f in frames], "cell", fw, fh)
