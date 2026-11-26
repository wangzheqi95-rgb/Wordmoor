import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LocalJsonRepository } from "./jsonRepo.js";
import { PostgresRepository, type SqlClient } from "./postgresRepo.js";
import type { Repository } from "./types.js";

const MIGRATIONS = fileURLToPath(new URL("../../../../supabase/migrations/", import.meta.url));

/** All migration files in order (shared by production setup and tests). */
export function migrationSql(): string[] {
  return readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(`${MIGRATIONS}${f}`, "utf8"));
}

/**
 * REPO=postgres + DATABASE_URL (e.g. the Supabase connection string) uses
 * Postgres; anything else uses the local JSON file.
 */
export async function createRepository(dataFile: string | null): Promise<Repository> {
  if (process.env.REPO === "postgres") {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("REPO=postgres needs DATABASE_URL");
    const pg = await import("pg");
    const pool = new pg.default.Pool({ connectionString: url, max: 10 });
    const db: SqlClient = { query: (sql, params) => pool.query(sql, params as unknown[]) as never };
    const tx = async <T>(fn: (c: SqlClient) => Promise<T>): Promise<T> => {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({ query: (sql, params) => client.query(sql, params as unknown[]) as never });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally {
        client.release();
      }
    };
    if (process.env.RUN_MIGRATIONS === "1") for (const sql of migrationSql()) await pool.query(sql);
    return new PostgresRepository(db, tx, () => pool.end());
  }
  return new LocalJsonRepository(dataFile);
}
