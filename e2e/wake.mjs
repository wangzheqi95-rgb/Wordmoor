// E2E: a sleeping game server (free hosting, 12/29). The client is built with VITE_SERVER_SLEEPS=1; while the
// server is down the town shows the "waking the server" banner, joins once the server is up, and joins again
// after the server restarts. Run: node e2e/wake.mjs (builds its own copy into /tmp/wordmoor-wake).
import { execFileSync } from "node:child_process";
import { assert, launch, startProcess, waitScene } from "./lib.mjs";

const OUT = "/tmp/wordmoor-wake", PORT = "2597";
// npx leaves its vite / tsx children running when killed: clear leftovers by their command line
const sweep = () => { for (const pat of ["vite preview --port 4317", "packages/server/src/index.ts"]) try { execFileSync("pkill", ["-f", pat]); } catch { /* none */ } };
sweep();
// run from the client folder: its own vite (the root one is a different major version)
execFileSync("npx", ["vite", "build", "--outDir", OUT, "--emptyOutDir"], {
  cwd: "packages/client", stdio: "ignore", env: { ...process.env, VITE_SERVER_URL: `ws://127.0.0.1:${PORT}`, VITE_SERVER_SLEEPS: "1" },
});
const web = await startProcess("npx", ["vite", "preview", "--port", "4317", "--strictPort", "--outDir", OUT, "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const startServer = () => startProcess("npx", ["tsx", "packages/server/src/index.ts"], "listening", { PORT, DATA_FILE: `/tmp/wordmoor-wake-${Date.now()}.json` });
const browser = await launch();
let server = null, failed = false;
const banner = (page) => page.evaluate(() => document.querySelector("[data-test=wake-banner]")?.textContent ?? null);
const inTown = (page) => page.evaluate(() => !!window.__game.scene.getScene("Town")?.me);
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  if (process.env.DEBUG) page.on("console", (m) => console.log("  [page]", m.text().slice(0, 200)));
  await page.addInitScript(() => localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, settings: {}, avatar: null, ageGroup: "adult" })));
  await page.goto("http://localhost:4317/");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 });
  await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Town"); });
  await waitScene(page, "Town");
  await page.waitForFunction(() => !!document.querySelector("[data-test=wake-banner]"), null, { timeout: 15000 });
  assert(/伺服器喚醒中/.test(await banner(page)), `server asleep: the banner says it is waking (${await banner(page)})`);
  await page.screenshot({ path: "e2e-output/wake-banner.png" });
  server = await startServer();
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town")?.me, null, { timeout: 30000 });
  assert(await inTown(page), "server up: the town joins by itself");
  assert((await banner(page)) === null, "server up: the banner is gone");
  // the host restarts the server (free plans do this at any time)
  server.kill("SIGKILL"); server = null; sweep();
  if (process.env.DEBUG) { await page.waitForTimeout(1000); console.log("  procs:", execFileSync("sh", ["-c", "pgrep -af index.ts || true"]).toString()); for (let i = 0; i < 4; i++) { await page.waitForTimeout(4000); console.log("  state:", await page.evaluate(() => { const s = window.__game.scene.getScene("Town"); return JSON.stringify({ active: s.scene.isActive(), me: !!s.me, toast: s.toastText?.text, conn: s.net?.room?.connection?.isOpen, banner: document.querySelector("[data-test=wake-banner]")?.textContent }); })); } }
  await page.waitForFunction(() => !window.__game.scene.getScene("Town")?.me || !!document.querySelector("[data-test=wake-banner]"), null, { timeout: 20000 });
  assert(true, "server restarted: the town notices the lost connection");
  server = await startServer();
  await page.waitForFunction(() => !!window.__game.scene.getScene("Town")?.me && !document.querySelector("[data-test=wake-banner]"), null, { timeout: 60000 });
  assert(await inTown(page), "server back: the town joins again by itself");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server?.kill("SIGKILL");
  web.kill();
  sweep();
}
process.exit(failed || process.exitCode ? 1 : 0);
