// Main-city districts (2026-12-26): the market and 麵包谷 are drawn with their art, the plaza's north steps lead into
// the market on foot, pieces sort with the hero by foot line. Screenshots near each district's exits for the art
// supervision (e2e-tmp/city-*.png).
//   pkill -f vite; npx tsx e2e/city-shots.mjs
import { mkdirSync } from "node:fs";
import { assert, enterGame, launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const CLIENT_PORT = 5196;
const outDir = new URL("../e2e-tmp/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
let failed = false;
try {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await enterGame(page);
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem("wordmoor.state.v1") ?? "{}");
    st.learning = "en"; st.native = st.native ?? "zh-Hant"; st.bands = { en: "A1" }; st.introSeen = true;
    localStorage.setItem("wordmoor.state.v1", JSON.stringify(st));
  });
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__game.scene.getScenes(true)[0].scene.start("Town"));
  await waitScene(page, "Town", 30000);
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 });
  await page.waitForTimeout(1500);

  // walk from the plaza up the north steps into the market
  const len = await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); t.path = t.walk.path(t.me.pos, { x: 700, y: -90 }); return t.path.length; });
  assert(len > 0, `a path leads from the plaza into the market (${len} waypoints)`);
  await page.waitForFunction(() => { const t = window.__game.scene.getScene("Town"); return t.me.pos.y < -60 && !t.path.length; }, null, { timeout: 40000 });
  await page.waitForTimeout(1200);
  const cell = await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); return { x: t.me.p.x, y: t.me.p.y, py: t.me.pos.y }; });
  assert(cell.y < 0, `the server took the walk into the market (cell ${cell.x},${cell.y})`);
  await page.screenshot({ path: `${outDir}city-market-south-exit.png` });
  // further in: by the stalls, then the east exit
  await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); t.path = t.walk.path(t.me.pos, { x: 1300, y: -768 + 430 }); });
  await page.waitForFunction(() => { const t = window.__game.scene.getScene("Town"); return !t.path.length && t.me.speed === 0; }, null, { timeout: 40000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${outDir}city-market-east-exit.png` });
  // behind a stall: the stall's roof hides the hero (foot-line sort)
  const behind = await page.evaluate(() => {
    const t = window.__game.scene.getScene("Town");
    const p = t.cityPieces.find((i) => i.texture.key === "city_market_stall-red");
    return p ? { depth: p.depth, x: p.x + p.width / 2, y: p.y } : null;
  });
  assert(!!behind, "the market's stall pieces are drawn");
  // stand just behind the red stall (feet above its foot line): it is drawn over the hero, a see-through copy shows
  await page.evaluate(() => {
    const t = window.__game.scene.getScene("Town");
    if (t.net) t.net.move = () => {};
    const p = t.cityPieces.find((i) => i.texture.key === "city_market_stall-red");
    t.path = []; t.me.pos = { x: p.x + p.width / 2, y: p.depth - 14 };
  });
  await page.waitForTimeout(1200);
  const hidden = await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); return !!t.ghost?.visible; });
  assert(hidden, "standing behind a market stall, the stall covers the hero (see-through copy shown)");
  await page.screenshot({ path: `${outDir}city-market-behind-stall.png` });

  // 麵包谷: the plaza's west edge does not meet its east exit yet (plaza art), so look at it by moving the camera and
  // the hero there without telling the server
  await page.evaluate(() => {
    const t = window.__game.scene.getScene("Town");
    if (t.net) t.net.move = () => {};
    t.path = []; t.me.pos = { x: -1376 + 1290, y: 400 };
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}city-breadvalley-east-exit.png` });
  await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); t.me.pos = { x: -1376 + 470, y: 300 }; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}city-breadvalley-bakery.png` });
  await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); t.me.pos = { x: -1376 + 688, y: 700 }; });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${outDir}city-breadvalley-south-exit.png` });
  assert(!errors.length, `no page errors ${errors.slice(0, 2).join(" | ")}`);
  await ctx.close();
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  await server.close?.();
  process.exit(failed || process.exitCode ? 1 : 0);
}
