import { DEFAULT_BATTLE_CONFIG, type BattleConfig } from "@lingo/shared";
import { DEFAULT_QUEUE_CONFIG, type QueueConfig } from "./matchmaking.js";

export interface ServerConfig {
  port: number;
  /** Network address to listen on (HOST env, e.g. 127.0.0.1 for this machine only); unset = all addresses. */
  host?: string;
  dataFile: string | null;
  battle: BattleConfig;
  queue: QueueConfig;
  introMs: number;
  /** Seconds a dropped player has to reconnect before forfeiting. */
  reconnectGraceSec: number;
  /** Seconds both players have to join a reserved battle room. */
  joinTimeoutSec: number;
  corsOrigins: string[] | "*";
  /** Max guest accounts created per IP per hour (abuse limit). */
  guestsPerIpPerHour: number;
}

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const env = process.env;
  return {
    port: Number(env.PORT ?? 2567),
    ...(env.HOST ? { host: env.HOST } : {}),
    dataFile: env.DATA_FILE ?? new URL("../.data/db.json", import.meta.url).pathname,
    battle: DEFAULT_BATTLE_CONFIG,
    queue: DEFAULT_QUEUE_CONFIG,
    introMs: 1800,
    reconnectGraceSec: 5, // design doc v3.6: 5 s to come back; missed rounds count as timeouts
    joinTimeoutSec: 15,
    corsOrigins: env.CORS_ORIGINS ? env.CORS_ORIGINS.split(",") : "*",
    guestsPerIpPerHour: Number(env.GUESTS_PER_IP_PER_HOUR ?? 30),
    ...overrides,
  };
}
