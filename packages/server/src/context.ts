import type { WordEntry } from "@lingo/shared";
import type { ServerConfig } from "./config.js";
import type { Repository } from "./repo/types.js";

/** Process-wide services shared by HTTP handlers and Colyseus rooms. */
export interface AppContext {
  config: ServerConfig;
  repo: Repository;
  bank: readonly WordEntry[];
}

let current: AppContext | null = null;

export function setContext(c: AppContext): void {
  current = c;
}

export function ctx(): AppContext {
  if (!current) throw new Error("App context not initialised");
  return current;
}
