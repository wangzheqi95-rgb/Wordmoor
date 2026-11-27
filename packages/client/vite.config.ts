import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/** Emits precache.json (all built files) so the service worker can cache the game for offline play. */
function precacheList(): Plugin {
  return {
    name: "wordmoor-precache",
    apply: "build",
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).map((f) => `/${f}`);
      this.emitFile({ type: "asset", fileName: "precache.json", source: JSON.stringify({ version: Date.now(), files }) });
    },
  };
}

/**
 * DEV ONLY (vite serve): POST /__dev/scene-walk?name=<scene>&kind=walk|occ saves the walkable (or occlusion) grid painted on the
 * scene preview page (/?scene=backdrop&name=<scene>) to art-source/scenes/<name>.walk.json and to the
 * served copy. Loopback requests only; the name and the grid are validated; nothing else is written.
 */
function sceneWalkSaver(): Plugin {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  return {
    name: "wordmoor-scene-walk-saver",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__dev/scene-walk", (req, res) => {
        const addr = req.socket.remoteAddress ?? "";
        const local = addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
        const params = new URL(req.url ?? "", "http://x").searchParams;
        const name = params.get("name") ?? "", kind = params.get("kind") ?? "walk";
        if (req.method !== "POST" || !local || !/^[a-z0-9-]{1,40}$/.test(name) || !["walk", "occ"].includes(kind)) { res.statusCode = 403; res.end("forbidden"); return; }
        let body = "";
        req.on("data", (c: Buffer) => { body += c; if (body.length > 1_000_000) req.destroy(); });
        req.on("end", () => {
          try {
            const g = JSON.parse(body) as { cols: number; rows: number; cells: string[] };
            const ok = Number.isInteger(g.cols) && Number.isInteger(g.rows) && g.cols > 0 && g.rows > 0 && g.cols <= 512 && g.rows <= 512 &&
              Array.isArray(g.cells) && g.cells.length === g.rows && g.cells.every((l) => typeof l === "string" && l.length === g.cols && /^[01]*$/.test(l));
            if (!ok) throw new Error("bad grid");
            const json = JSON.stringify({ cols: g.cols, rows: g.rows, cells: g.cells }) + "\n";
            mkdirSync(`${root}art-source/scenes`, { recursive: true });
            writeFileSync(`${root}art-source/scenes/${name}.${kind}.json`, json);
            writeFileSync(`${root}packages/client/public/assets/scenes/${name}.${kind}.json`, json);
            res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ saved: name }));
          } catch { res.statusCode = 400; res.end("bad request"); }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [precacheList(), sceneWalkSaver()],
  // 5273 (not Vite's default 5173) so it does not collide with other local Vite projects.
  server: { port: 5273, host: true },
  preview: { port: 4173, host: true },
  build: {
    outDir: "dist",
    target: "es2022",
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { manualChunks: { phaser: ["phaser"] } } },
  },
});
