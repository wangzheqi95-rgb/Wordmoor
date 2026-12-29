// E2E: delete account from Settings (12/29). Tap once (arms, turns red), tap again: the server forgets the account,
// this device's save is wiped and the game restarts fresh. Desktop + phone screenshots: e2e-output/delete-*.png
import { execFileSync } from "node:child_process";
import { assert, launch, startProcess } from "./lib.mjs";

const OUT = "/tmp/wordmoor-del", PORT = "2593";
const sweep = () => { for (const pat of ["vite preview --port 4318", "packages/server/src/index.ts"]) try { execFileSync("pkill", ["-f", pat]); } catch { /* none */ } };
sweep();
execFileSync("npx", ["vite", "build", "--outDir", OUT, "--emptyOutDir"], { cwd: "packages/client", stdio: "ignore", env: { ...process.env, VITE_SERVER_URL: `ws://127.0.0.1:${PORT}` } });
const web = await startProcess("npx", ["vite", "preview", "--port", "4318", "--strictPort", "--outDir", OUT, "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const server = await startProcess("npx", ["tsx", "packages/server/src/index.ts"], "listening", { PORT, DATA_FILE: `/tmp/wordmoor-del-${Date.now()}.json` });
const browser = await launch();
let failed = false;
try {
  for (const [name, vp] of [["desktop", { width: 1280, height: 720 }], ["phone", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    await page.goto("http://localhost:4318/");
    await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
    // a guest account on this device
    const g = await page.evaluate(async (port) => {
      const r = await (await fetch(`http://127.0.0.1:${port}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
      const k = "wordmoor.state.v1"; const s = JSON.parse(localStorage.getItem(k) ?? "{}");
      s.account = { userId: r.userId, token: r.token, name: r.name }; localStorage.setItem(k, JSON.stringify(s));
      return r;
    }, PORT);
    await page.reload();
    await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { const g = window.__game; for (const s of g.scene.getScenes(true)) g.scene.stop(s.scene.key); g.scene.start("Settings"); });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `e2e-output/delete-${name}-1.png` });
    const box = await page.evaluate(() => { const c = document.querySelector("canvas").getBoundingClientRect(); const g = window.__game; return { x: c.left, y: c.top, sx: c.width / g.scale.width, sy: c.height / g.scale.height, H: g.scale.height }; });
    const tap = () => page.mouse.click(box.x + 80 * box.sx, box.y + (box.H - 40) * box.sy);
    await tap(); await page.waitForTimeout(400);
    await page.screenshot({ path: `e2e-output/delete-${name}-2-armed.png` });
    const me1 = await page.evaluate(async ([port, tok]) => (await fetch(`http://127.0.0.1:${port}/api/me`, { headers: { authorization: `Bearer ${tok}` } })).status, [PORT, g.token]);
    assert(me1 === 200, `${name}: one tap does not delete`);
    await Promise.all([page.waitForEvent("load"), tap()]);
    await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
    const me2 = await page.evaluate(async ([port, tok]) => (await fetch(`http://127.0.0.1:${port}/api/me`, { headers: { authorization: `Bearer ${tok}` } })).status, [PORT, g.token]);
    assert(me2 === 401, `${name}: second tap deletes the account on the server`);
    const left = await page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1") ?? "null")?.account ?? null);
    assert(left === null || left.userId !== g.userId, `${name}: this device forgot the account`);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `e2e-output/delete-${name}-3-fresh.png` });
    await ctx.close();
  }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close(); server.kill(); web.kill(); sweep();
}
process.exit(failed || process.exitCode ? 1 : 0);
