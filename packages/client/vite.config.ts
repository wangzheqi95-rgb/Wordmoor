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

export default defineConfig({
  plugins: [precacheList()],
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
