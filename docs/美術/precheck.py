#!/usr/bin/env python3
"""
交件前快速檢查（只讀圖，不改任何檔案）。見 docs/美術/交件與檢查.md。
  python3 docs/美術/precheck.py [資料夾或 png ...]     （預設 art-source/inbox）
依檔名判斷種類：
  lobby-*            大廳：1376x768、畫滿（不能有洋紅）、不能有大片純黑
  wake-*             喚醒物：洋紅背景、4x2 格、每格一個物件、不碰格線
  其他               怪物表：洋紅背景、剛好 3 個大形狀、彼此分開、腳底線接近、面向（只提醒）
需要 Pillow（本機已有）。
"""
import os
import sys
from collections import deque

from PIL import Image

W_OK, H_OK = 1376, 768


def is_key(p):
    # 跟匯入工具 hardKey 同一個判斷：r>150、b>150、g<110、r 和 b 差 < 90
    r, g, b = p[:3]
    return r > 150 and b > 150 and g < 110 and abs(r - b) < 90


def mask_of(im):
    w, h = im.size
    px = im.load()
    return [[not is_key(px[x, y]) for x in range(w)] for y in range(h)]


def shapes(mask, min_px=40):
    h, w = len(mask), len(mask[0])
    seen = [[False] * w for _ in range(h)]
    out = []
    for y in range(h):
        for x in range(w):
            if not mask[y][x] or seen[y][x]:
                continue
            q = deque([(x, y)])
            seen[y][x] = True
            n, x0, y0, x1, y1 = 0, x, y, x, y
            while q:
                cx, cy = q.popleft()
                n += 1
                x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and mask[ny][nx] and not seen[ny][nx]:
                        seen[ny][nx] = True
                        q.append((nx, ny))
            if n >= min_px:
                out.append({"n": n, "box": (x0, y0, x1, y1)})
    return sorted(out, key=lambda s: -s["n"])


def check_size(im, notes):
    if im.size != (W_OK, H_OK):
        w, h = im.size
        if abs(w / h - W_OK / H_OK) < 0.01:
            notes.append(f"尺寸 {w}x{h}：比例對（16:9），但不是 1376x768，匯入前要縮到 1376x768")
        else:
            notes.append(f"✗ 尺寸 {w}x{h}：不是 16:9，要重產或裁切")


def key_share(im):
    w, h = im.size
    px = im.load()
    step = 4
    tot = key = 0
    for y in range(0, h, step):
        for x in range(0, w, step):
            tot += 1
            key += is_key(px[x, y])
    return key / tot


def check_monster(im, notes):
    corners = [im.getpixel(p) for p in ((2, 2), (im.width - 3, 2), (2, im.height - 3), (im.width - 3, im.height - 3))]
    if not all(is_key(c) for c in corners):
        notes.append("✗ 四個角不是洋紅：背景要純洋紅 #ff00ff")
    # 用縮小一半的圖找形狀（快）
    small = im.resize((im.width // 2, im.height // 2), Image.NEAREST)
    sh = shapes(mask_of(small), min_px=10)
    if len(sh) < 3:
        notes.append(f"✗ 只找到 {len(sh)} 個形狀：三個姿勢可能黏在一起，或少畫了")
        return
    bodies = sorted(sh[:3], key=lambda s: s["box"][0])
    if sh[2]["n"] < sh[0]["n"] * 0.25:
        notes.append("? 第 3 大的形狀很小：可能是兩個姿勢黏在一起，第 3 塊其實是碎片")
    for a, b in zip(bodies, bodies[1:]):
        gap = (b["box"][0] - a["box"][2]) * 2
        if gap < 12:
            notes.append(f"? 兩個姿勢之間只隔 {max(gap, 0)} px，可能會黏在一起（建議 ≥ 40）")
    feet = [s["box"][3] * 2 for s in bodies]
    heights = [(s["box"][3] - s["box"][1]) * 2 for s in bodies]
    widths = [(s["box"][2] - s["box"][0]) * 2 for s in bodies]
    notes.append(f"姿勢高度 {heights}、寬度 {widths}、腳底 y {feet}")
    if max(feet) - min(feet) > 60:
        notes.append("? 三個姿勢的腳底高低差 > 60 px：檢查是否有東西垂到腳下（帶子、水柱、影子）")
    if max(heights) > 560:
        notes.append("? 有姿勢高 > 560 px：縮小後會比其他怪物大很多（頭目可以，一般怪物太大）")
    if min(heights) < 200:
        notes.append("? 有姿勢高 < 200 px：縮小後會太小")
    extra = len(sh) - 3
    if extra > 25:
        notes.append(f"? 碎片很多（{extra} 塊）：特效可以少一點")


def check_wake(im, notes):
    small = im.resize((im.width // 2, im.height // 2), Image.NEAREST)
    m = mask_of(small)
    h, w = len(m), len(m[0])
    cw, ch = w / 4, h / 2
    for k in range(8):
        cx, cy = int((k % 4) * cw), int((k // 4) * ch)
        cells = [row[cx:int(cx + cw)] for row in m[cy:int(cy + ch)]]
        filled = sum(sum(r) for r in cells)
        touch = any(cells[0]) or any(cells[-1]) or any(r[0] or r[-1] for r in cells)
        state = "空" if filled == 0 else ("✗ 碰到格線" if touch else "OK")
        notes.append(f"第 {k + 1} 格：{state}")


def check_lobby(im, notes):
    share = key_share(im)
    if share > 0.01:
        notes.append(f"✗ 有 {share:.0%} 是洋紅：大廳要整張畫滿，不能有洋紅背景")
    px = im.load()
    dark = sum(1 for y in range(0, im.height, 4) for x in range(0, im.width, 4) if sum(px[x, y][:3]) < 60)
    dshare = dark / ((im.height // 4) * (im.width // 4))
    if dshare > 0.08:
        notes.append(f"? 很暗的像素佔 {dshare:.0%}：可能是重的投影或夜景（大廳要白天、淡影子）")
    notes.append("其餘（8 個地點、沒有文字、物件分開、畫風）要用眼睛看，照交件與檢查.md 的清單")


def main(args):
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    targets = args or [os.path.join(root, "art-source", "inbox")]
    files = []
    for t in targets:
        if os.path.isdir(t):
            files += [os.path.join(t, f) for f in sorted(os.listdir(t)) if f.lower().endswith(".png")]
        else:
            files.append(t)
    if not files:
        print("沒有找到 png。")
        return
    for f in files:
        name = os.path.basename(f)
        im = Image.open(f).convert("RGBA")
        notes = []
        check_size(im, notes)
        if name.startswith("lobby-"):
            kind = "大廳"
            check_lobby(im, notes)
        elif name.startswith("wake-"):
            kind = "喚醒物"
            check_wake(im, notes)
        else:
            kind = "怪物"
            check_monster(im, notes)
        bad = any(n.startswith("✗") for n in notes)
        print(f"{'✗' if bad else '○'} {name}（{kind}）")
        for n in notes:
            print(f"    {n}")


if __name__ == "__main__":
    main(sys.argv[1:])
