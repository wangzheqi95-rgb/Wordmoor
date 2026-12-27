// E2E (tsx): two browsers in the town see each other, walk, chat with filtering, become friends,
// one invites the other to a friendly duel which starts for both; visiting + liking a house.
import { mkdirSync } from "node:fs";
import { assert, launch, sceneTexts, startProcess, waitScene, enterGame } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const CLIENT_PORT = Number(process.env.TOWN_E2E_PORT ?? 5197);
const outDir = new URL("../e2e-output/", import.meta.url).pathname;
mkdirSync(outDir, { recursive: true });
const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(CLIENT_PORT), "--strictPort", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
let failed = false;

async function player(locale, native) {
  const ctx = await browser.newContext({ locale, viewport: { width: 960, height: 540 } });
  await ctx.addInitScript((native) => {
    if (!localStorage.getItem("wordmoor.state.v1")) localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native, learning: "en", bands: { en: "A1" }, review: {}, account: null, introDone: true }));
  }, native);
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e) + " @ " + (e.stack ?? "").split("\n").slice(1,4).join(" | ")));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  await enterGame(page);
  // the town is the home screen now (the menu is one tap away): wait for whichever comes first, then the town
  await page.waitForFunction(() => window.__game.scene.getScenes(true).some((s) => s.scene.key === "Town" || s.scene.key === "Menu"), null, { timeout: 60000 });
  await page.evaluate(() => { if (!window.__game.scene.isActive("Town")) window.__game.scene.getScenes(true)[0].scene.start("Town"); });
  await waitScene(page, "Town");
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 15000 });
  return page;
}
const townEval = (page, fn, arg) => page.evaluate(([src, arg]) => new Function("s", "arg", src)(window.__game.scene.getScene("Town"), arg), [fn, arg]);

try {
  const a = await player("zh-TW", "zh-Hant");
  const b = await player("ja-JP", "ja");
  await b.waitForFunction(() => window.__game.scene.getScene("Town").others.size === 1, null, { timeout: 10000 });
  await a.waitForFunction(() => window.__game.scene.getScene("Town").others.size === 1, null, { timeout: 10000 });
  assert(true, "both players see each other in town");
  await a.waitForTimeout(600);
  await a.screenshot({ path: `${outDir}town.png` });

  // a walks 3 cells left (smooth walking: waypoints are feet positions); b sees the movement
  const start = await townEval(a, "return { x: s.me.p.x, y: s.me.p.y };");
  await townEval(a, "s.path = arg.map((c) => s.cellPos(c.x, c.y));", [1, 2, 3].map((d) => ({ x: start.x - d, y: start.y })));
  await b.waitForFunction((x) => [...window.__game.scene.getScene("Town").others.values()][0].p.x === x, start.x - 3, { timeout: 5000 });
  assert(true, "movement replicated to the other player");

  // chat: filtered text and a preset phrase that b sees in Japanese
  await townEval(a, "s.net.chat({ kind: 'text', text: 'hi stupid' });");
  await b.waitForFunction(() => [...window.__game.scene.getScene("Town").others.values()][0].lastText === "hi ******", null, { timeout: 5000 });
  assert(true, "free-text chat arrives filtered");
  await a.waitForTimeout(3500);
  await townEval(a, "s.net.chat({ kind: 'preset', phrase: 'thanks' });");
  await b.waitForFunction(() => {
    const o = [...window.__game.scene.getScene("Town").others.values()][0];
    return o.bubble && o.bubble.getData("text") === "ありがとう！";
  }, null, { timeout: 5000 });
  assert(true, "preset phrase shown in the viewer's language (ja)");
  await b.screenshot({ path: `${outDir}/town-b.png` });

  // friends
  const bId = await townEval(b, "return s.me.p.id;");
  const aId = await townEval(a, "return s.me.p.id;");
  await townEval(a, "s.net.friend({ kind: 'request', userId: arg });", bId);
  await b.waitForFunction(() => window.__game.scene.getScene("Town").requests.length === 1, null, { timeout: 5000 });
  await townEval(b, "s.net.friend({ kind: 'accept', userId: arg });", aId);
  await a.waitForFunction(() => window.__game.scene.getScene("Town").friends.length === 1, null, { timeout: 5000 });
  assert(true, "friend request accepted; both are friends");
  await townEval(a, "s.openFriends();");
  assert((await sceneTexts(a)).some((t) => t.startsWith("好友（1）")), "friends list shows count");
  await townEval(a, "s.closePanel?.();");

  // duel invite -> both move to a friendly battle
  await townEval(a, "s.net.invite(arg);", bId);
  await b.waitForFunction(() => !!window.__game.scene.getScene("Town").panel, null, { timeout: 5000 });
  assert((await sceneTexts(b)).some((t) => t.includes("が対戦に誘っています")), "invite popup shown to b (ja)");
  await b.screenshot({ path: `${outDir}/town-invite.png` });
  await townEval(b, "s.net.answerInvite(arg, true);", aId);
  await Promise.all([a, b].map((p) => p.waitForFunction(() => window.__game.scene.isActive("Battle") && window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 15000 })));
  const ma = await a.evaluate(() => window.__game.scene.getScene("Battle").match);
  assert(ma && !ma.opponent.isBot, "friendly duel started between the two players");
  await a.screenshot({ path: `${outDir}/town-duel.png` });

  // visit b's house from a and like it
  await a.evaluate((id) => window.__game.scene.getScene("Battle").scene.start("House", { userId: id }), bId);
  await waitScene(a, "House");
  await a.waitForFunction(() => window.__game.scene.getScene("House").online, null, { timeout: 5000 });
  await a.evaluate(() => window.__game.scene.getScene("House").like());
  assert((await server.context.repo.getUser(bId)).social.likesReceived === 1, "like stored on b's house");
  assert([...a.errors, ...b.errors].length === 0, `no page errors ${[...a.errors, ...b.errors].join(" | ")}`);
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  client.kill();
  await server.close();
}
process.exit(failed ? 1 : 0);
