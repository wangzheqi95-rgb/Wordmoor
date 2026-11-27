import { readFileSync, writeFileSync } from "node:fs";

export interface ManifestEntry {
  key: string;
  kind: "battle" | "town" | "tile" | "furniture" | "background";
  file: string;
  provided: boolean;
  frameWidth: number;
  frameHeight: number;
}

/** Add or update one entry in the client asset manifest (edits in place, keeps other entries). */
export function upsertManifestEntry(manifestPath: string, entry: ManifestEntry): void {
  const m = JSON.parse(readFileSync(manifestPath, "utf8")) as { entries: ManifestEntry[] };
  const i = m.entries.findIndex((e) => e.key === entry.key);
  if (i >= 0) m.entries[i] = { ...m.entries[i], ...entry };
  else m.entries.push(entry);
  writeFileSync(manifestPath, JSON.stringify(m, null, 2) + "\n");
}
