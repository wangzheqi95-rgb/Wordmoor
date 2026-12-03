import { createServer, type Server as HttpServer } from "node:http";
import { fileURLToPath } from "node:url";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { loadSeedBank } from "@lingo/content";
import { loadConfig, type ServerConfig } from "./config.js";
import { setContext, type AppContext } from "./context.js";
import { createHttpApp } from "./http.js";
import { createRepository } from "./repo/factory.js";
import type { Repository } from "./repo/types.js";
import { BattleRoom } from "./rooms/BattleRoom.js";
import { QueueRoom } from "./rooms/QueueRoom.js";
import { TownRoom } from "./rooms/TownRoom.js";

export interface GameServer {
  port: number;
  context: AppContext;
  close(): Promise<void>;
}

export async function startGameServer(overrides: Partial<ServerConfig> = {}, repo?: Repository): Promise<GameServer> {
  const config = loadConfig(overrides);
  const context: AppContext = {
    config,
    repo: repo ?? (await createRepository(config.dataFile)),
    bank: loadSeedBank(),
  };
  setContext(context);
  const app = createHttpApp(context);
  const http: HttpServer = createServer(app);
  const gameServer = new Server({ transport: new WebSocketTransport({ server: http }), greet: false });
  gameServer.define("queue", QueueRoom);
  gameServer.define("battle", BattleRoom);
  // one town room per lobby (every chapter has its own lobby, design doc §24)
  gameServer.define("town", TownRoom).filterBy(["lobby"]);
  await gameServer.listen(config.port, config.host);
  const addr = http.address();
  const port = typeof addr === "object" && addr ? addr.port : config.port;
  return {
    port,
    context,
    async close() {
      await gameServer.gracefullyShutdown(false);
      await context.repo.close();
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const s = await startGameServer();
  console.log(`Wordmoor server listening on :${s.port} (data: ${s.context.config.dataFile})`);
  const stop = async () => { await s.close(); process.exit(0); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
