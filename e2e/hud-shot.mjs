// HUD screenshot of the town (desktop + phone) for art review. Usage: node e2e/hud-shot.mjs <base url> <out prefix>
import { launch, enterGame, waitScene } from "./lib.mjs";
const BASE = process.argv[2] ?? "http://127.0.0.1:5280", OUT = process.argv[3] ?? "/tmp/hud";
const browser = await launch();
for (const [tag, vp] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844, deviceScaleFactor: 2 }]]) {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor ?? 1 });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem("wordmoor.state.v1")) localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null }));
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?time=day`);
  await enterGame(page);
  await waitScene(page, "Menu", 60000);
  await page.evaluate(() => { if (!window.__game.scene.isActive("Town")) window.__game.scene.getScene("Menu").scene.start("Town"); });
  await waitScene(page, "Town", 60000);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}-${tag}.png` });
  // no map label may show while it overlaps a HUD panel (review 2026-12-03); walk the camera over the whole map
  const clash = await page.evaluate(async () => {
    const s = window.__game.scene.getScene("Town"), cam = s.cameras.main, bad = new Set();
    cam.stopFollow();
    const b = cam.getBounds();
    for (let y = b.y; y <= b.y + b.height; y += 60) for (let x = b.x; x <= b.x + b.width; x += 80) {
      cam.centerOn(x, y); cam.preRender(); s.fadeObjectsInFront(s.me);
      const z = cam.zoom;
      for (const c of s.spotSigns) {
        if (c.alpha === 0) continue;
        const w = c.width / 2, h = c.height / 2, sx = (c.x - w - cam.worldView.x) * z, sy = (c.y - h - cam.worldView.y) * z;
        if (s.hudRects.some((r) => sx < r.x + r.w && sx + w * 2 * z > r.x && sy < r.y + r.h && sy + h * 2 * z > r.y)) bad.add(c.list?.find((o) => o.type === "Text")?.text ?? "?");
      }
    }
    return [...bad];
  });
  console.log(`${tag}: labels under HUD ${clash.length ? "FAIL " + clash.join(", ") : "none - ok"}`);
  if (clash.length) process.exitCode = 1;
  await ctx.close();
}
await browser.close();
console.log("ok");
