// 浮空學院 district (0,0) of the main city (12/29): drawn, walkable, its pieces sort with the hero, and its east exit
// leads into the market on foot. Screenshots for the art supervision (e2e-tmp/sky-*.png).
//   pkill -f vite; npx tsx e2e/skyacademy-shots.mjs
import { mkdirSync } from "node:fs";
import { assert, enterGame, launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const CLIENT_PORT = 5195;
const outDir = new URL("../e2e-tmp/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
const OX = -1376, OY = -768; // the district's top-left in world px
const CLEAR = { "1-1": 3, "1-2": 3, "1-3": 3, "1-4": 3, "1-5": 3, "1-6": 3, "ch1-boss": 3, "2-1": 3, "2-2": 3, "2-3": 3, "2-4": 3, "2-5": 3, "2-6": 3, "ch2-boss": 3 };
let failed = false;
try {
  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await enterGame(page);
  await page.evaluate((clear) => {
    const st = JSON.parse(localStorage.getItem("wordmoor.state.v1") ?? "{}");
    st.learning = "en"; st.native = st.native ?? "zh-Hant"; st.bands = { en: "A1" }; st.introSeen = true; st.adventure = { en: clear };
    localStorage.setItem("wordmoor.state.v1", JSON.stringify(st));
  }, CLEAR);
  await page.reload();
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__game.scene.getScenes(true)[0].scene.start("Town"));
  await waitScene(page, "Town", 30000);
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 });
  await page.waitForTimeout(1500);
  const pieces = await page.evaluate(() => window.__game.scene.getScene("Town").cityPieces.filter((p) => p.texture.key.startsWith("city_ch2_")).length);
  assert(pieces === 26, `the district's 26 pieces are drawn (${pieces})`);

  const stand = async (name, x, y) => {
    await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); if (t.net) t.net.move = () => {}; t.path = []; t.me.pos = { x, y }; }, [OX + x, OY + y]);
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${outDir}sky-${name}.png` });
  };
  await stand("academy-east", 712, 190);      // east of the academy's right wing, feet just below its foot line
  const ghost = await page.evaluate(() => !!window.__game.scene.getScene("Town").ghost?.visible);
  await stand("fence-front", 485, 404);        // right in front (south) of the academy's front fence
  const front = await page.evaluate(() => { const t = window.__game.scene.getScene("Town"); return { ghost: !!t.ghost?.visible, d: t.me.sprite?.depth ?? null }; });
  assert(!front.ghost, "in front of the fence the hero is drawn over it");
  await stand("cliff-edge", 134, 450);         // at the west cliff, on the last walkable strip
  const onCliff = await page.evaluate(([x, y]) => window.__game.scene.getScene("Town").walk.ok?.(x, y) ?? null, [OX + 134, OY + 450]);
  // past the edge is not walkable
  const pastEdge = await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); return t.walk.path(t.me.pos, { x, y }).length; }, [OX + 60, OY + 450]);
  assert(pastEdge === 0, `no path leads past the cliff edge (${pastEdge})`);

  // walk out through the east exit into the market
  await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); t.net = t.net; t.path = []; t.me.pos = { x, y }; }, [OX + 1150, OY + 400]);
  await page.waitForTimeout(800);
  const len = await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); t.path = t.walk.path(t.me.pos, { x, y }); return t.path.length; }, [120, OY + 372]);
  assert(len > 0, `a path leads from the academy's east exit into the market (${len} waypoints)`);
  await page.waitForFunction(() => { const t = window.__game.scene.getScene("Town"); return t.me.pos.x > -40 && t.me.pos.x < 40; }, null, { timeout: 40000 });
  await page.screenshot({ path: `${outDir}sky-east-exit-crossing.png` });
  await page.waitForFunction(() => { const t = window.__game.scene.getScene("Town"); return !t.path.length && t.me.speed === 0; }, null, { timeout: 40000 });
  await page.waitForTimeout(1000);
  const end = await page.evaluate(() => window.__game.scene.getScene("Town").me.pos.x);
  assert(end > 60, `the hero walked into the market (x ${Math.round(end)})`);
  await page.screenshot({ path: `${outDir}sky-east-exit-market.png` });
  // and back south into 麵包谷 through the south exit
  await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); t.path = []; t.me.pos = { x, y }; }, [OX + 760, OY + 600]);
  await page.waitForTimeout(800);
  const len2 = await page.evaluate(([x, y]) => { const t = window.__game.scene.getScene("Town"); t.path = t.walk.path(t.me.pos, { x, y }); return t.path.length; }, [OX + 688, 120]);
  assert(len2 > 0, `a path leads through the south exit into 麵包谷 (${len2} waypoints)`);
  await page.waitForFunction(() => { const t = window.__game.scene.getScene("Town"); return t.me.pos.y > -40 && t.me.pos.y < 40; }, null, { timeout: 40000 });
  await page.screenshot({ path: `${outDir}sky-south-exit-crossing.png` });
  console.log(JSON.stringify({ ghostAtAcademyEast: ghost, onCliff }));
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
