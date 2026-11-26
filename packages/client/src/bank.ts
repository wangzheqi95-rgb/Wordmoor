import { loadSeedBank } from "@lingo/content";
import type { WordEntry } from "@lingo/shared";

/** Offline word bank (bundled). Online battles use the server's copy. */
export const BANK: readonly WordEntry[] = loadSeedBank();
