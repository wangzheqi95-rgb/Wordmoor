// Character audit screenshots (desktop 1280x720, device scale 2): each screen with the player's character, plus a
// zoomed crop around the character. Usage: tsx e2e/character-shots.mjs <outDir> <prefix>
import { mkdirSync } from "node:fs";
import { launch, startProcess, waitScene } from "./lib.mjs";
import { startGameServer } from "../packages/server/src/index.ts";
import { LocalJsonRepository } from "../packages/server/src/repo/jsonRepo.ts";

const [outDir, prefix = "audit"] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const PORT = 5194;
const server = await startGameServer({ port: 0, dataFile: null }, new LocalJsonRepository(null));
const client = await startProcess("npx", ["vite", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1", "--bypass-lock", "--config", "packages/client/vite.config.ts", "packages/client"], "Local", { VITE_SERVER_URL: `ws://localhost:${server.port}` });
const browser = await launch();
try {
  const g = await (await fetch(`http://localhost:${server.port}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, locale: "zh-TW" });
  await ctx.addInitScript((account) => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account, settings: {}, avatar: null, ageGroup: "adult" })), { userId: g.userId, token: g.token, name: g.name });
  const page = await ctx.newPage();
  const go = async (scene, data) => {
    await page.goto(`http://localhost:${PORT}/`);
    await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 60000 });
    await page.evaluate(([sc, d]) => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start(sc, d); }, [scene, data]);
    await waitScene(page, scene, 20000);
  };
  /** Screenshot plus a crop around the character (found by its texture key), enlarged. */
  const shoot = async (name, findChar) => {
    await page.screenshot({ path: `${outDir}/${prefix}-${name}.png` });
    const box = await page.evaluate(findChar);
    if (box) await page.screenshot({ path: `${outDir}/${prefix}-${name}-zoom.png`, clip: box });
  };
  // a box around the first image whose texture is a style-A frame, in CSS pixels
  const aBox = (sceneKey, camKey) => `(() => {
    const game = window.__game, s = game.scene.getScene(${JSON.stringify(sceneKey)});
    const all = []; const walk = (l) => { for (const o of l) { all.push(o); if (o.list) walk(o.list); } }; walk(s.children.list);
    const o = all.find((x) => x.texture && /^avf/.test(x.texture.key) && x.visible);
    if (!o) return null;
    const b = o.getBounds(); const cam = ${camKey ? `s.${camKey}` : "null"} ?? s.cameras.main;
    const r = game.canvas.getBoundingClientRect(), k = r.width / game.scale.width;
    const v = cam.worldView, cx = ((b.centerX - v.x) * cam.zoom + cam.x) * k + r.left, cy = ((b.centerY - v.y) * cam.zoom + cam.y) * k + r.top;
    const half = Math.max(b.width, b.height) * cam.zoom * k * 0.9;
    return { x: Math.max(0, cx - half), y: Math.max(0, cy - half), width: half * 2, height: half * 2 };
  })()`;
  await go("Title", {}); await page.waitForTimeout(1200); await shoot("title", aBox("Title"));
  await go("Avatar", { fromMenu: true }); await page.waitForTimeout(1000); await shoot("avatar", aBox("Avatar"));
  await go("Town", {}); await page.waitForFunction(() => !!window.__game.scene.getScene("Town").me, null, { timeout: 20000 }); await page.waitForTimeout(1500);
  await shoot("town", `(() => { const s = window.__game.scene.getScene("Town"), o = s.me.sprite, cam = s.cameras.main, game = window.__game;
    const r = game.canvas.getBoundingClientRect(), k = r.width / game.scale.width, b = o.getBounds(), v = cam.worldView;
    const cx = (b.centerX - v.x) * cam.zoom * k + r.left, cy = (b.centerY - v.y) * cam.zoom * k + r.top, half = 140;
    return { x: cx - half, y: cy - half, width: half * 2, height: half * 2 }; })()`);
  await go("House", {}); await page.waitForTimeout(1500); await shoot("house", aBox("House"));
  await go("Battle", { mode: "stage", stageId: "1-1", chapterId: "ch1" });
  await page.waitForFunction(() => window.__game.scene.getScene("Battle").round >= 1, null, { timeout: 20000 }); await page.waitForTimeout(800);
  await shoot("battle", `(() => { const s = window.__game.scene.getScene("Battle"), o = s.youSprite, game = window.__game;
    const r = game.canvas.getBoundingClientRect(), k = r.width / game.scale.width, b = o.getBounds();
    return { x: r.left + (b.x - 20) * k, y: r.top + (b.y - 20) * k, width: (b.width + 40) * k, height: (b.height + 40) * k }; })()`);
  console.log("done");
} finally { await browser.close(); client.kill(); await server.close(); }
