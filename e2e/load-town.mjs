// Load test (12/29): N players (default 50, one town line) walk around the main city and chat for D seconds against a
// real server process. Reports the server's CPU and memory, and how long a move takes to reach another player.
// Run: npx tsx e2e/load-town.mjs [players=50] [seconds=60]   (REPO=postgres DATABASE_URL=… to test against Postgres)
import { execFileSync } from "node:child_process";
import { Client } from "@colyseus/sdk";
import { TOWN, TOWN_MSG, TOWN_SPAWN, lobbyWalkable } from "@lingo/shared";
import { startProcess } from "./lib.mjs";

const N = Number(process.argv[2] ?? 50), SECS = Number(process.argv[3] ?? 60), PORT = "2592";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { execFileSync("pkill", ["-f", "packages/server/src/index.ts"]); } catch { /* none */ }
const server = await startProcess("npx", ["tsx", "packages/server/src/index.ts"], "listening", { PORT, DATA_FILE: `/tmp/wordmoor-load-${Date.now()}.json`, GUESTS_PER_IP_PER_HOUR: "10000" });
const serverPid = () => Number(execFileSync("pgrep", ["-f", "-n", "node.*packages/server/src/index.ts"]).toString().trim());
// CPU share since the last sample, from /proc (ps %cpu is a lifetime average); 100 = one full core
let last = null;
const sample = () => {
  const pid = serverPid();
  const f = execFileSync("cat", [`/proc/${pid}/stat`]).toString().split(") ")[1].split(" ");
  const ticks = Number(f[11]) + Number(f[12]), now = Date.now();
  const rss = Number(execFileSync("ps", ["-o", "rss=", "-p", String(pid)]).toString().trim());
  const cpu = last ? Math.round((ticks - last.ticks) / 100 / ((now - last.now) / 1000) * 1000) / 10 : 0;
  last = { ticks, now };
  return { cpu, rssMb: Math.round(rss / 1024) };
};

const sentAt = new Map(); // `${id}:${x}:${y}` -> ms
const lat = [];
let moves = 0, rejected = 0, chats = 0, bubbles = 0;
const players = [];
for (let i = 0; i < N; i++) {
  const g = await (await fetch(`http://127.0.0.1:${PORT}/api/guest`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json();
  const client = new Client(`ws://127.0.0.1:${PORT}`);
  const room = await client.joinOrCreate("town", { token: g.token, learning: "en", native: "en", lobby: "ch1" });
  const p = { id: g.userId, room, x: TOWN_SPAWN.x, y: TOWN_SPAWN.y };
  room.onMessage(TOWN_MSG.init, (m) => { const me = m.players?.find((q) => q.id === g.userId); if (me) { p.x = me.x; p.y = me.y; } });
  room.onMessage(TOWN_MSG.moved, (m) => { if (i === 0) { const t = sentAt.get(`${m.id}:${m.x}:${m.y}`); if (t) lat.push(Date.now() - t); } });
  room.onMessage(TOWN_MSG.moveRejected, (m) => { rejected++; p.x = m.x; p.y = m.y; });
  room.onMessage(TOWN_MSG.bubble, () => { if (i === 0) bubbles++; });
  room.onMessage("*", () => {});
  players.push(p);
}
const rooms = new Set(players.map((p) => p.room.roomId)).size;
console.log(`${N} players joined (${rooms} town line${rooms > 1 ? "s" : ""}); walking and chatting for ${SECS}s…`);
sample(); await sleep(5000);
const idle = sample();
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
let running = true;
const loops = players.map(async (p, i) => {
  let dir = DIRS[i % 4];
  await sleep(Math.random() * 500);
  while (running) {
    if (Math.random() < 0.2) dir = DIRS[Math.floor(Math.random() * 4)];
    const nx = p.x + dir[0], ny = p.y + dir[1];
    if (lobbyWalkable("ch1", nx, ny)) {
      p.x = nx; p.y = ny; moves++;
      sentAt.set(`${p.id}:${nx}:${ny}`, Date.now());
      p.room.send(TOWN_MSG.move, { x: nx, y: ny });
    } else dir = DIRS[Math.floor(Math.random() * 4)];
    if (Math.random() < 0.01) { chats++; p.room.send(TOWN_MSG.chat, { kind: "emote", emote: "wave" }); }
    await sleep(TOWN.minStepMs * 1.6 + Math.random() * 60);
  }
});
const samples = [];
const t0 = Date.now();
while (Date.now() - t0 < SECS * 1000) { await sleep(5000); samples.push(sample()); }
running = false;
await Promise.all(loops);
lat.sort((a, b) => a - b);
const pct = (q) => lat.length ? lat[Math.min(lat.length - 1, Math.floor(q * lat.length))] : NaN;
const cpu = samples.map((s) => s.cpu), rss = samples.map((s) => s.rssMb);
console.log(JSON.stringify({
  players: N, seconds: SECS, lines: rooms, movesSent: moves, movesPerSec: Math.round(moves / SECS), rejected, chats, bubblesSeenByOne: bubbles,
  moveLatencyMs: { samples: lat.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: lat.at(-1) },
  serverCpuPercent: { idle: idle.cpu, avg: Math.round(cpu.reduce((a, b) => a + b, 0) / cpu.length), max: Math.max(...cpu) },
  serverMemoryMb: { afterJoin: idle.rssMb, max: Math.max(...rss) },
}, null, 2));
for (const p of players) await p.room.leave().catch(() => {});
server.kill();
try { execFileSync("pkill", ["-f", "packages/server/src/index.ts"]); } catch { /* none */ }
process.exit(0);
