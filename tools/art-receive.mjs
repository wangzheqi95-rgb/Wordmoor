// One-off local receiver so images open in the browser (Gemini) can be saved into art-source/.
// Not started by any script; run manually with `node tools/art-receive.mjs` and stop it right after use.
// Binds 127.0.0.1 only. PNG names only, 20 MB cap, never overwrites. Stop it when done.
import { createServer } from "node:http";
import { existsSync, writeFileSync, readdirSync, statSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("../art-source/", import.meta.url));
// Gemini and Google Flow (labs.google) pages may send; any other origin gets no CORS header.
const ORIGINS = ["https://gemini.google.com", "https://labs.google"];
let reqOrigin = "";
const MAX = 20 * 1024 * 1024;
// Optional single "avatar/", "scenes/", "monsters/", "furniture/" or "d/" (art direction D, 2026-11-29) subfolder; no other path parts allowed.
const SUBDIRS = ["avatar/", "scenes/", "monsters/", "furniture/", "d/"];
const okName = (n) => typeof n === "string" && /^((avatar|scenes|monsters|furniture|d)\/)?[A-Za-z0-9_-][A-Za-z0-9._-]*\.png$/.test(n) && !n.includes("..");
const received = [];

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", ORIGINS.includes(reqOrigin) ? reqOrigin : ORIGINS[0]);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
}
function reply(res, code, body) {
  cors(res);
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX * 1.4) { reject(new Error("too-large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
function save(res, name, buf) {
  if (!okName(name)) return reply(res, 400, { error: "bad-name" });
  if (buf.length === 0 || buf.length > MAX) return reply(res, 413, { error: "bad-size" });
  if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return reply(res, 415, { error: "not-a-png" });
  const path = DIR + name;
  if (existsSync(path)) return reply(res, 409, { error: "exists" });
  for (const sub of SUBDIRS) if (name.startsWith(sub)) mkdirSync(DIR + sub, { recursive: true });
  writeFileSync(path, buf, { flag: "wx" });
  received.push({ name, bytes: buf.length });
  console.log(`saved ${name} (${buf.length} bytes)`);
  return reply(res, 200, { saved: name, bytes: buf.length });
}

// Same-origin relay page: receives [{name, data(base64)}] via window.name or postMessage from Gemini.
const RECV_PAGE = `<!doctype html><meta charset="utf-8"><title>waiting</title><body style="font:14px monospace">
<script>
async function upload(files) {
  let ok = 0;
  for (const f of files || []) {
    try {
      const r = await fetch("/upload-form", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ name: f.name, data: f.data }) });
      const t = await r.text();
      if (r.ok) ok++;
      document.body.insertAdjacentText("beforeend", f.name + " " + r.status + " " + t + "\\n");
    } catch (e) {
      document.body.insertAdjacentText("beforeend", f.name + " ERR " + e + "\\n");
    }
  }
  document.title = "done:" + ok + "/" + (files || []).length;
}
if (window.name && window.name.startsWith("{")) {
  try { const p = JSON.parse(window.name); window.name = ""; upload(p.files); } catch (e) { document.body.textContent = "bad window.name: " + e; }
}
window.addEventListener("message", (ev) => {
  if (!["https://gemini.google.com", "https://labs.google"].includes(ev.origin)) return;
  if (ev.data && Array.isArray(ev.data.files)) upload(ev.data.files);
});
if (window.opener) for (const o of ["https://gemini.google.com", "https://labs.google"]) { try { window.opener.postMessage("wm-ready", o); } catch (e) {} }
</script>`;

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    reqOrigin = String(req.headers.origin ?? "");
    if (req.method === "OPTIONS") { cors(res); res.writeHead(204); res.end(); return; }
    if (req.method === "GET" && url.pathname === "/status") {
      const list = (sub) => (existsSync(DIR + sub) ? readdirSync(DIR + sub) : []).filter((f) => f.endsWith(".png")).map((f) => ({ name: sub + f, bytes: statSync(DIR + sub + f).size }));
      const files = [...list(""), ...SUBDIRS.flatMap((s) => list(s))];
      return reply(res, 200, { received, files });
    }
    if (req.method === "GET" && url.pathname === "/recv") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "Access-Control-Allow-Private-Network": "true" });
      res.end(RECV_PAGE);
      return;
    }
    if (req.method === "POST" && url.pathname === "/upload") return save(res, url.searchParams.get("name"), await readBody(req));
    if (req.method === "POST" && url.pathname === "/upload-form") {
      const form = new URLSearchParams((await readBody(req)).toString("utf8"));
      return save(res, form.get("name"), Buffer.from(form.get("data") ?? "", "base64"));
    }
    reply(res, 404, { error: "not-found" });
  } catch (e) {
    reply(res, 500, { error: String(e.message ?? e) });
  }
}).listen(5299, "127.0.0.1", () => console.log("art-receive listening on http://127.0.0.1:5299"));
