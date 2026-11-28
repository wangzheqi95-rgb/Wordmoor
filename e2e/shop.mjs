// E2E (run with tsx): buy furniture in the Shop scene, arrange it in the House scene, verify on the server.
import { mkdirSync } from "node:fs";
import { assert, launch, sceneTexts, startProcess, waitScene, enterGame } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const CLIENT_PORT = 5198;
const outDir = new URL("../e2e-output/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });

const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const api = `http://localhost:${server.port}`;
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
let failed = false;
try {
  const g = await (await fetch(`${api}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native: "zh-Hant" }) })).json();
  const u = await server.context.repo.getUser(g.userId);
  u.coins = 2500;
  u.xp = 2000; // a few levels, to unlock level-gated items
  await server.context.repo.saveUser(u);

  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 960, height: 540 } });
  await ctx.addInitScript((account) => {
    localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account }));
  }, { userId: g.userId, token: g.token, name: g.name });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await enterGame(page);
  await waitScene(page, "Menu", 60000);
  await page.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Shop"));
  await waitScene(page, "Shop");
  await page.waitForFunction(() => window.__game.scene.getScene("Shop").profile !== null, null, { timeout: 10000 });
  let texts = await sceneTexts(page);
  assert(texts.includes("家具店") && texts.includes("稻草床"), "shop lists localised furniture");
  assert(texts.some((t) => t.startsWith("2500 金幣")), "shop shows the account's coins");
  await page.screenshot({ path: `${outDir}/shop.png` });

  await page.evaluate(() => { const s = window.__game.scene.getScene("Shop"); return s.buy(s.shop.items.find((i) => i.id === "straw_bed")); });
  await page.evaluate(() => { const s = window.__game.scene.getScene("Shop"); return s.buy(s.shop.items.find((i) => i.id === "potted_fern")); });
  texts = await sceneTexts(page);
  assert(texts.some((t) => t.startsWith("2000 金幣")), "coins deducted by the server (2500 - 300 - 200)");
  assert(texts.includes("買到了蕨類盆栽！"), "purchase confirmation");

  await page.evaluate(() => window.__game.scene.getScene("Shop").scene.start("House"));
  await waitScene(page, "House");
  await page.waitForFunction(() => window.__game.scene.getScene("House").online, null, { timeout: 10000 });
  await page.evaluate(() => { const s = window.__game.scene.getScene("House"); s.edit = true; s.selected = s.house.items.find((i) => i.itemId === "straw_bed"); s.draw(); });
  await page.evaluate(() => window.__game.scene.getScene("House").tapCell(0, 0));
  await page.evaluate(() => { const s = window.__game.scene.getScene("House"); s.selected = s.house.items.find((i) => i.itemId === "potted_fern"); return s.tapCell(1, 0); });
  texts = await sceneTexts(page);
  assert(texts.includes("那裡放不下"), "overlapping placement rejected by the server");
  await page.evaluate(() => window.__game.scene.getScene("House").tapCell(5, 2));
  const saved = (await server.context.repo.getUser(g.userId)).house.items;
  assert(saved.find((i) => i.itemId === "straw_bed").at?.x === 0, "bed placed at (0,0) on the server");
  assert(saved.find((i) => i.itemId === "potted_fern").at?.x === 5, "fern placed at (5,2) on the server");
  await page.evaluate(() => { const s = window.__game.scene.getScene("House"); s.edit = false; s.draw(); });
  await page.screenshot({ path: `${outDir}/house.png` });
  assert(errors.length === 0, `no page errors ${errors.join(" | ")}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  await server.close();
}
process.exit(failed ? 1 : 0);
