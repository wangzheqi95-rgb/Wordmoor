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
  await ctx.close();
}
await browser.close();
console.log("ok");
