// E2E (run with tsx): friends' weekly board in the menu, then a daily gift that pays the friend on the server.
import { mkdirSync } from "node:fs";
import { assert, launch, sceneTexts, startProcess, waitScene, enterGame } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";
import { countGoal } from "../packages/server/src/goals.ts";

const CLIENT_PORT = Number(process.env.FRIENDS_E2E_PORT ?? 5194);
const outDir = new URL("../e2e-output/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });

const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const api = `http://localhost:${server.port}`;
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
let failed = false;
try {
  const guest = async () => (await fetch(`${api}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native: "zh-Hant" }) })).json();
  const [me, f1, f2] = [await guest(), await guest(), await guest()];
  const repo = server.context.repo;
  const users = await Promise.all([me, f1, f2].map((g) => repo.getUser(g.userId)));
  users[0].name = "小黑測試"; users[1].name = "Mika"; users[2].name = "Leo";
  users[0].social.friends = [f1.userId, f2.userId];
  users[1].social.friends = [me.userId];
  users[2].social.friends = [me.userId];
  users[0].createdAt -= 10 * 86400000; users[0].gamesPlayed = 30;
  [[0, 23, 4], [1, 31, 5], [2, 9, 2]].forEach(([i, c, b]) => { countGoal(users[i], "correct", c); countGoal(users[i], "battle", b); });
  for (const u of users) await repo.saveUser(u);
  const before = users[1].coins;

  const ctx = await browser.newContext({ locale: "zh-TW", viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  await ctx.addInitScript((account) => {
    localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account, ageGroup: "adult", pendingWeekly: [{ at: Date.now() - 60000, correct: 6, rounds: 10 }] }));
  }, { userId: me.userId, token: me.token, name: "小黑測試" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await enterGame(page);
  await waitScene(page, "Menu", 60000);
  await page.evaluate(() => window.__game.scene.getScene("Menu").openFriends());
  await page.waitForFunction(() => { const o = window.__game.scene.getScene("Menu").overlay; return o && o.list.length > 6; }, null, { timeout: 10000 });
  const texts = await sceneTexts(page);
  const order = ["Mika", "小黑測試（你）", "Leo"].map((n) => texts.indexOf(n));
  assert(order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), `board ranks by correct answers (${order})`);
  assert(texts.includes("答對 31 · 5 場"), "shows this week's numbers");
  assert(texts.includes("答對 29 · 5 場"), "an offline adventure battle queued on the device was added (23+6 correct, 4+1 battles)");
  assert((await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).pendingWeekly?.length ?? 0)) === 0, "queue cleared after sending");
  await page.screenshot({ path: `${outDir}/friends-weekly.png` });
  await page.evaluate((id) => window.__game.scene.getScene("Menu").sendGift(id), f1.userId);
  await page.waitForTimeout(800);
  const after = (await repo.getUser(f1.userId)).coins;
  assert(after === before + 20, `gift paid the friend on the server (${before} -> ${after})`);
  const texts2 = await sceneTexts(page);
  assert(texts2.includes("今天已經送過禮了，明天再來。"), "gift used up for today");
  assert(texts2.filter((t) => t === "🎁 ✓").length === 1, "only the gifted friend is ticked");
  await page.screenshot({ path: `${outDir}/friends-gift.png` });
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
