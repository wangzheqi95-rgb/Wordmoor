// E2E: real server + two browser contexts with different native languages get matched and finish a battle.
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assert, launch, playBattle, sceneTexts, startProcess, waitScene, enterGame } from "./lib.mjs";

const SERVER_PORT = 2577, CLIENT_PORT = 5199;
const outDir = new URL("../e2e-output/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const dataFile = join(mkdtempSync(join(tmpdir(), "wordmoor-e2e-")), "db.json");

const server = await startProcess("npx", ["tsx", "packages/server/src/index.ts"], "listening", { PORT: String(SERVER_PORT), DATA_FILE: dataFile });
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${SERVER_PORT}` });
const browser = await launch();
let failed = false;

async function player(locale, native) {
  const ctx = await browser.newContext({ locale, viewport: { width: 960, height: 540 } });
  await ctx.addInitScript((native) => {
    if (!localStorage.getItem("wordmoor.state.v1")) {
      localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native, learning: "en", bands: { en: "A1" }, review: {}, account: null }));
    }
  }, native);
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await enterGame(page);
  await waitScene(page, "Menu", 60000);
  return page;
}

try {
  const a = await player("zh-TW", "zh-Hant");
  const b = await player("es-ES", "es");
  for (const p of [a, b]) await p.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Battle", { mode: "online" }));
  await Promise.all([a, b].map((p) => p.waitForFunction(() => window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 30000 })));
  await a.waitForTimeout(300);
  await a.screenshot({ path: `${outDir}/online-a-battle.png` });
  await b.screenshot({ path: `${outDir}/online-b-battle.png` });
  const ma = await a.evaluate(() => window.__game.scene.getScene("Battle").match);
  const mb = await b.evaluate(() => window.__game.scene.getScene("Battle").match);
  assert(!ma.opponent.isBot && !mb.opponent.isBot, "both players matched with a human (no bot)");
  assert(ma.opponent.name === mb.you.name && mb.opponent.name === ma.you.name, "players see each other");
  const qa = await a.evaluate(() => window.__game.scene.getScene("Battle").lemma.text);
  const qb = await b.evaluate(() => window.__game.scene.getScene("Battle").lemma.text);
  assert(qa === qb, `same prompt word for both (${qa})`);
  // Network drop on b mid-battle: the client SDK reconnects by itself and the battle carries on.
  await b.evaluate(() => {
    const room = window.__game.scene.getScene("Battle").driver.battle;
    room.reconnection.minUptime = 0;
    window.__reconnected = false;
    room.onReconnect(() => { window.__reconnected = true; });
    void room.leave(false);
  });
  await b.waitForFunction(() => window.__reconnected === true, null, { timeout: 15000 });
  assert(true, "dropped player reconnected automatically");
  await Promise.all([playBattle(a, "random"), playBattle(b, "random")]);
  await a.waitForTimeout(500);
  await a.screenshot({ path: `${outDir}/online-a-result.png` });
  await b.screenshot({ path: `${outDir}/online-b-result.png` });
  const ta = await sceneTexts(a), tb = await sceneTexts(b);
  assert(ta.some((t) => /^\+\d+ 金幣/.test(t)), "zh-Hant player sees coin reward");
  assert(tb.some((t) => /^\+\d+ monedas/.test(t)), "es player sees coin reward");
  assert(ta.some((t) => t.startsWith("積分 1000 →")), "rating change shown");
  // the server writes its data file shortly after the match ends: wait for it (a fixed 600 ms was flaky)
  let db = null;
  for (let i = 0; i < 40; i++) {
    if (existsSync(dataFile)) { try { db = JSON.parse(readFileSync(dataFile, "utf8")); } catch { db = null; } }
    if (db && Object.keys(db.users).length === 2 && db.matches.length === 1) break;
    await new Promise((r) => setTimeout(r, 150));
  }
  assert(existsSync(dataFile), "server persisted data file");
  assert(Object.keys(db.users).length === 2 && db.matches.length === 1, "2 users and 1 match persisted");
  const coins = Object.values(db.users).map((u) => u.coins).sort((x, y) => x - y);
  console.log(`  info - coins after match: ${coins.join(", ")}; ratings: ${Object.values(db.users).map((u) => u.ratings.en).join(", ")}`);
  assert(a.errors.length === 0 && b.errors.length === 0, `no page errors ${[...a.errors, ...b.errors].join(" | ")}`);

  // Bot fallback through the real UI: a lone player gets a monster after ~10 s.
  const c = await player("ja-JP", "ja");
  await c.evaluate(() => window.__game.scene.getScene("Menu").scene.start("Battle", { mode: "online" }));
  await c.waitForFunction(() => window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 30000 });
  const mc = await c.evaluate(() => window.__game.scene.getScene("Battle").match);
  assert(mc.opponent.isBot, "lone player falls back to a bot");
  const oppName = await c.evaluate(() => window.__game.scene.getScene("Battle").oppName.text);
  assert(["カミコウモリ", "マドウショ", "ロウソクオバケ", "イシゴーレム", "ハネペンフクロウ", "フウロウガニ"].includes(oppName.trim()), `bot name localised for viewer (${oppName})`);
  await c.screenshot({ path: `${outDir}/online-bot-battle.png` });
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  server.kill();
}
process.exit(failed ? 1 : 0);
