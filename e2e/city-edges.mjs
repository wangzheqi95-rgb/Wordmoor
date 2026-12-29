// Main city edges and joins (12/29, 小黑's screenshots): stand at every edge of every built district and on every
// join between two pictures, by day and by night, on desktop and phone. Screenshots in e2e-tmp/edges/.
//   pkill -f vite; npx tsx e2e/city-edges.mjs [desktop|phone|both] [day|night|both]
import { mkdirSync } from "node:fs";
import { assert, enterGame, launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const CLIENT_PORT = 5194;
const outDir = new URL("../e2e-tmp/edges/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const which = process.argv[2] ?? "both", times = process.argv[3] ?? "both";
const W = 1376, H = 768;
// [name, world x, world y]: a spot near each edge facing a closed district, and on each join
export const SPOTS = process.env.SPOTS ? JSON.parse(process.env.SPOTS) : [
  ["breadvalley-south", -688, H - 110],        // 麵包谷 → 住宅區 (not built)
  ["plaza-south", 688, H - 110],                 // plaza → 天氣工坊 (ch4)
  ["plaza-east", W - 110, 400],                  // plaza → 蝸牛鐵道 (ch3)
  ["market-east", W - 110, -400],                // market → 對決場 (not built)
  ["join-breadvalley-plaza", 0, 520],           // 麵包谷 | plaza
  ["join-market-plaza", 900, 0],                // market | plaza
  ["join-academy-market", 0, -390],             // 浮空學院 | market
  ["join-academy-breadvalley", -688, 0],        // 浮空學院 | 麵包谷
];
const CLEAR = { "1-1": 3, "1-2": 3, "1-3": 3, "1-4": 3, "1-5": 3, "1-6": 3, "ch1-boss": 3, "2-1": 3, "2-2": 3, "2-3": 3, "2-4": 3, "2-5": 3, "2-6": 3, "ch2-boss": 3 };
const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
let failed = false;
try {
  const views = [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]].filter(([n]) => which === "both" || which === n);
  const phases = ["day", "night"].filter((p) => times === "both" || times === p);
  for (const [vn, vp] of views) for (const ph of phases) {
    const ctx = await browser.newContext({ locale: "zh-TW", viewport: vp, deviceScaleFactor: 1, ...(vn === "phone" ? { isMobile: true, hasTouch: true } : {}) });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`http://localhost:${CLIENT_PORT}/?time=${ph}`);
    await enterGame(page);
    await page.evaluate((clear) => {
      const st = JSON.parse(localStorage.getItem("wordmoor.state.v1") ?? "{}");
      st.learning = "en"; st.native = st.native ?? "zh-Hant"; st.bands = { en: "A1" }; st.introSeen = true; st.adventure = { en: clear }; st.lighting = "real";
      localStorage.setItem("wordmoor.state.v1", JSON.stringify(st));
    }, process.env.LOCKED ? {} : CLEAR);
    await page.reload();
    await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length > 0, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__game.scene.getScenes(true)[0].scene.start("Town"));
    await waitScene(page, "Town", 30000);
    await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 });
    await page.waitForTimeout(1500);
    for (const [name, x, y] of SPOTS) {
      await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); if (t.net) t.net.move = () => {}; t.path = []; t.me.pos = { x, y }; }, [x, y]);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${outDir}${vn}-${ph}-${name}.png` });
    }
    if (!process.env.SPOTS) {
      // feet stop before the fog: the last 110 px before a closed district are not walkable; open joins stay open
      const shut = await page.evaluate(() => { const w = window.__game.scene.getScene("Town").walk; return [[688, 768 - 60], [1376 - 60, 400], [-688, 768 - 60], [1376 - 60, -400]].map(([x, y]) => w.pointOk(x, y)); });
      assert(shut.every((v) => !v), `${vn} ${ph}: feet stop before the fog on all four closed edges (${shut})`);
      const through = await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); return [t.walk.path({ x: 731, y: 445 }, { x: -200, y: 500 }).length, t.walk.path({ x: 731, y: 445 }, { x: 900, y: -200 }).length, t.walk.path({ x: -1376 + 1150, y: -768 + 400 }, { x: 120, y: -396 }).length]; });
      assert(through.every((n) => n > 0), `${vn} ${ph}: the open joins are still walkable (${through})`);
    }
    assert(!errors.length, `${vn} ${ph}: no page errors ${errors.slice(0, 2).join(" | ")}`);
    await ctx.close();
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  await server.close?.();
  process.exit(failed || process.exitCode ? 1 : 0);
}
