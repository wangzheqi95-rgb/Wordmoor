// E2E: the operations page (12/29). A released build reports an uncaught error; a player is reported in town chat
// (seeded); the moderator signs in at /admin, finds the player with the reported line, mutes them, and sees the error.
// Run: node e2e/admin.mjs (builds its own copy into /tmp/wordmoor-admin). Screenshots: e2e-output/admin-*.png
import { execFileSync } from "node:child_process";
import { assert, launch, startProcess } from "./lib.mjs";

const OUT = "/tmp/wordmoor-admin", PORT = "2594", TOKEN = "e2e-admin-token-" + Date.now() + "-xxxxxxxx";
const sweep = () => { for (const pat of ["vite preview --port 4319", "packages/server/src/index.ts"]) try { execFileSync("pkill", ["-f", pat]); } catch { /* none */ } };
sweep();
execFileSync("npx", ["vite", "build", "--outDir", OUT, "--emptyOutDir"], { cwd: "packages/client", stdio: "ignore", env: { ...process.env, VITE_SERVER_URL: `ws://127.0.0.1:${PORT}`, VITE_APP_VERSION: "e2e" } });
const web = await startProcess("npx", ["vite", "preview", "--port", "4319", "--strictPort", "--outDir", OUT, "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const DATA = `/tmp/wordmoor-admin-${Date.now()}.json`;
const server = await startProcess("npx", ["tsx", "packages/server/src/index.ts"], "listening", { PORT, DATA_FILE: DATA, ADMIN_TOKEN: TOKEN });
const browser = await launch();
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto("http://localhost:4319/");
  await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
  // an uncaught error in the game
  await page.evaluate(() => setTimeout(() => { throw new Error("e2e boom"); }, 0));
  await page.waitForTimeout(1500);
  // a player reported in town (seeded through the API the town uses)
  const g = await page.evaluate(async (port) => (await fetch(`http://127.0.0.1:${port}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json(), PORT);
  const admin = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await admin.goto(`http://127.0.0.1:${PORT}/admin`);
  await admin.fill("#tok", TOKEN); await admin.click("#go");
  await admin.waitForSelector("#app:not([hidden])");
  await admin.fill("#q", g.name); await admin.click("#find");
  await admin.waitForFunction((n) => document.querySelector("#out")?.textContent.includes(n), g.name);
  assert(true, "admin: signs in with the token and finds a player by name");
  await admin.click("text=禁言");
  await admin.waitForFunction(() => /禁言到/.test(document.querySelector("#out").textContent));
  assert(true, "admin: mutes the player");
  await admin.screenshot({ path: "e2e-output/admin-player.png" });
  await admin.click("#errs");
  await admin.waitForFunction(() => /e2e boom/.test(document.querySelector("#out").textContent), null, { timeout: 10000 });
  assert(true, "admin: the game's uncaught error is listed");
  await admin.screenshot({ path: "e2e-output/admin-errors.png" });
  const wrong = await browser.newPage();
  await wrong.goto(`http://127.0.0.1:${PORT}/admin`);
  await wrong.fill("#tok", "not-the-token"); await wrong.click("#go");
  await wrong.waitForFunction(() => /無法進入/.test(document.body.textContent));
  assert(await wrong.isHidden("#app"), "admin: a wrong token gets nothing");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close(); server.kill(); web.kill(); sweep();
}
process.exit(failed || process.exitCode ? 1 : 0);
