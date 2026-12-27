// Screens for art supervision after the 12/27 structure fixes: town 老墨水, his intro talk, bread bun hurt, the hut door.
// Run: npx tsx e2e/fix-shots.mjs <out dir>
import { mkdirSync } from "node:fs";
import { launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const OUT = process.argv[2] ?? new URL("../e2e-output/fix-shots/", import.meta.url).pathname;
const PORT = 5196;
const game = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${game.port}` });
const browser = await launch();
for (const [tag, viewport] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]]) {
  const dir = `${OUT}/${tag}`; mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ locale: "zh-TW", viewport, deviceScaleFactor: 1, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, avatar: null, ageGroup: "adult", introDone: false })));
  await page.goto(`http://localhost:${PORT}/?time=day`);
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 60000 });
  const go = (k, d) => page.evaluate(([k, d]) => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start(k, d); }, [k, d]);
  await go("Town", {});
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town")?.me, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${dir}/1-town-oldink.png` });
  await go("Adventure", { chapterId: "ch1", intro: true });
  await waitScene(page, "Adventure"); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${dir}/2-oldink-talk.png` });
  await go("Battle", { mode: "stage", stageId: "1-1" });
  await waitScene(page, "Battle"); await page.waitForTimeout(2500);
  await page.evaluate(() => { const s = window.__game.scene.getScene("Battle"); s.oppSprite.setFrame(2); s.oppSprite.x += 6; s.time.paused = true; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${dir}/3-bread-hurt.png` });
  await go("House", {});
  await waitScene(page, "House", 20000); await page.waitForTimeout(2000);
  await page.screenshot({ path: `${dir}/4-house-enter.png` });
  for (const [x, y, n] of [[2, 5, "5-house-front-left"], [5, 6, "6-house-doorstep"]]) {
    await page.evaluate(([x, y]) => { const s = window.__game.scene.getScene("House"); s.heroAt = { x, y }; s.draw(); }, [x, y]);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/${n}.png` });
  }
  await ctx.close();
}
await browser.close(); client.kill(); await game.close?.(); process.exit(0);
