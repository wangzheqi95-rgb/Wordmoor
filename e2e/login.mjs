// E2E: signing in (12/29) against a stand-in for Supabase Auth. Google: the stand-in sends the browser straight back
// with a signed access token, as Supabase does after Google; email: the link request is accepted. Checks: the guest
// becomes a signed-in account, the token leaves the address bar, and a second device signing in with the same login
// gets the same account. Run: node e2e/login.mjs (builds its own copy into /tmp/wordmoor-login).
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { assert, launch, startProcess } from "./lib.mjs";
import { signJwt } from "../packages/server/src/jwt.ts";

const OUT = "/tmp/wordmoor-login", PORT = "2596", AUTH = 2595, SECRET = "e2e-secret-" + Date.now();
const sweep = () => { for (const pat of ["vite preview --port 4318", "packages/server/src/index.ts"]) try { execFileSync("pkill", ["-f", pat]); } catch { /* none */ } };
sweep();
let emailAsked = null;
const auth = createServer((req, res) => {
  const u = new URL(req.url, `http://localhost:${AUTH}`);
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "*");
  if (req.method === "OPTIONS") { res.end(); return; }
  if (u.pathname === "/auth/v1/authorize") {
    const token = signJwt({ sub: "google-user-1", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600, email: "p@example.com" }, SECRET);
    res.writeHead(302, { location: `${u.searchParams.get("redirect_to")}#access_token=${token}&token_type=bearer&expires_in=3600` }); res.end(); return;
  }
  if (u.pathname === "/auth/v1/otp" && req.method === "POST") {
    let b = ""; req.on("data", (c) => { b += c; }); req.on("end", () => { emailAsked = { body: JSON.parse(b), redirect: u.searchParams.get("redirect_to"), key: req.headers.apikey }; res.end("{}"); });
    return;
  }
  res.statusCode = 404; res.end();
}).listen(AUTH);
execFileSync("npx", ["vite", "build", "--outDir", OUT, "--emptyOutDir"], {
  cwd: "packages/client", stdio: "ignore",
  env: { ...process.env, VITE_SERVER_URL: `ws://127.0.0.1:${PORT}`, VITE_SUPABASE_URL: `http://localhost:${AUTH}`, VITE_SUPABASE_ANON_KEY: "anon-e2e" },
});
const web = await startProcess("npx", ["vite", "preview", "--port", "4318", "--strictPort", "--outDir", OUT, "--config", "packages/client/vite.config.ts", "packages/client"], "Local");
const server = await startProcess("npx", ["tsx", "packages/server/src/index.ts"], "listening", { PORT, DATA_FILE: `/tmp/wordmoor-login-${Date.now()}.json`, SUPABASE_JWT_SECRET: SECRET });
const browser = await launch();
let failed = false;
const seed = (page) => page.addInitScript(() => { if (!localStorage.getItem("wordmoor.state.v1")) localStorage.setItem("wordmoor.state.v1", JSON.stringify({ native: "zh-Hant", learning: "en", bands: { en: "A1" }, review: {}, account: null, settings: {}, avatar: null, ageGroup: "adult" })); });
const acct = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).account);
const title = async (page) => {
  await page.goto("http://localhost:4318/");
  await page.waitForFunction(() => window.__game?.scene?.getScenes(true).length > 0 && !window.__game.scene.isActive("Boot"), null, { timeout: 30000 })

  await page.evaluate(() => { for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start("Title"); });
  await page.waitForTimeout(1500);
};
try {
  // device 1: plays as a guest first, then signs in with Google
  const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p1 = await ctx1.newPage(); await seed(p1);
  p1.on("pageerror", (e) => console.log("  [pageerror]", String(e).slice(0, 300)));
  await title(p1);
  const guest = await p1.evaluate(async () => { const r = await fetch("http://127.0.0.1:2596/api/guest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native: "zh-Hant" }) }); const g = await r.json(); const s = JSON.parse(localStorage.getItem("wordmoor.state.v1")); s.account = { userId: g.userId, token: g.token, name: g.name }; localStorage.setItem("wordmoor.state.v1", JSON.stringify(s)); return g; });
  await title(p1);
  await p1.evaluate(() => window.__game.scene.getScene("Title").openLogin());
  await p1.waitForSelector("#wm-login");
  await p1.screenshot({ path: "e2e-output/login-dialog-phone.png" });
  // email: a bad address is caught here; a good one asks Supabase for a link back to this page
  await p1.fill("#wm-login-e", "nope"); await p1.click("#wm-login-s");
  await p1.waitForFunction(() => document.querySelector("#wm-login-msg").textContent.length > 0);
  assert(/Email/.test(await p1.textContent("#wm-login-msg")), "email: a bad address is refused before sending");
  await p1.fill("#wm-login-e", "p@example.com"); await p1.click("#wm-login-s");
  await p1.waitForFunction(() => /信箱/.test(document.querySelector("#wm-login-msg").textContent));
  assert(emailAsked?.body.email === "p@example.com" && emailAsked.redirect === "http://localhost:4318/" && emailAsked.key === "anon-e2e", "email: Supabase is asked for a sign-in link back to the game");
  // Google: off to the provider and straight back with a token
  await Promise.all([p1.waitForURL(/localhost:4318\/#access_token=/), p1.click("#wm-login-g")]).catch(() => {});
  await p1.waitForFunction(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).account?.linked === true, null, { timeout: 30000 });
  const a1 = await acct(p1);
  assert(a1.userId === guest.userId, "Google: the guest account itself is now signed in (progress kept)");
  assert(!p1.url().includes("access_token"), `the token is gone from the address bar (${p1.url()})`);
  const me = await p1.evaluate(async (tok) => (await fetch("http://127.0.0.1:2596/api/me", { headers: { authorization: `Bearer ${tok}` } })).json(), a1.token);
  assert(me.linked === true, "server: the profile says signed in");
  // device 2: a fresh browser signs in with the same Google account and gets the same player
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p2 = await ctx2.newPage(); await seed(p2);
  await title(p2);
  await p2.evaluate(() => window.__game.scene.getScene("Title").openLogin());
  await p2.waitForSelector("#wm-login");
  await p2.screenshot({ path: "e2e-output/login-dialog-desktop.png" });
  await Promise.all([p2.waitForURL(/access_token=/), p2.click("#wm-login-g")]).catch(() => {});
  await p2.waitForFunction(() => JSON.parse(localStorage.getItem("wordmoor.state.v1")).account?.linked === true, null, { timeout: 30000 });
  assert((await acct(p2)).userId === guest.userId, "second device: the same Google login opens the same player");
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: "e2e-output/login-done-desktop.png" });
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  auth.close(); server.kill(); web.kill(); sweep();
}
process.exit(failed || process.exitCode ? 1 : 0);
