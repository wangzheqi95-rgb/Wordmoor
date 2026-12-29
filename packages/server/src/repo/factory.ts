import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LocalJsonRepository } from "./jsonRepo.js";
import { PostgresRepository, type SqlClient } from "./postgresRepo.js";
import type { Repository } from "./types.js";

const MIGRATIONS = fileURLToPath(new URL("../../../../supabase/migrations/", import.meta.url));

const migrationFiles = (): string[] => readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();

/** All migration files in order (shared by production setup and tests). */
export function migrationSql(): string[] {
  return migrationFiles().map((f) => readFileSync(`${MIGRATIONS}${f}`, "utf8"));
}

/**
 * Apply the migrations this database hasn't had yet, each once (recorded in schema_migrations), so
 * RUN_MIGRATIONS=1 can stay on: hosts restart the server often (free tiers, 12/29) and some
 * statements (create policy) fail when run twice.
 */
export async function applyMigrations(db: SqlClient): Promise<string[]> {
  await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set(((await db.query("select name from schema_migrations")) as { rows: { name: string }[] }).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const f of migrationFiles()) {
    if (done.has(f)) continue;
    await db.query(readFileSync(`${MIGRATIONS}${f}`, "utf8"));
    await db.query("insert into schema_migrations (name) values ($1)", [f]);
    applied.push(f);
  }
  return applied;
}

/**
 * TLS for the database. Supabase needs TLS and signs with its own root certificate: put that certificate
 * (Supabase dashboard → Database settings → SSL) in DATABASE_CA to verify it, or set DATABASE_SSL=no-verify
 * to encrypt without checking (weaker). Neither set: whatever the connection string says.
 */
function sslOption(): { ca: string } | { rejectUnauthorized: false } | undefined {
  const ca = process.env.DATABASE_CA;
  if (ca) return { ca: ca.replace(/\\n/g, "\n") };
  if (process.env.DATABASE_SSL === "no-verify") return { rejectUnauthorized: false };
  return undefined;
}

/**
 * REPO=postgres + DATABASE_URL (e.g. the Supabase connection string) uses
 * Postgres; anything else uses the local JSON file.
 */
export async function createRepository(dataFile: string | null): Promise<Repository> {
  // a hosted server loses its disk on every restart: keep players' data in the database there
  if (process.env.NODE_ENV === "production" && process.env.REPO !== "postgres" && process.env.ALLOW_FILE_REPO !== "1") {
    throw new Error("NODE_ENV=production needs REPO=postgres and DATABASE_URL (the JSON file would be wiped on restart); set ALLOW_FILE_REPO=1 to override");
  }
  if (process.env.REPO === "postgres") {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("REPO=postgres needs DATABASE_URL");
    const pg = await import("pg");
    const ssl = sslOption();
    const pool = new pg.default.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 5), ...(ssl ? { ssl } : {}) });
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
    if (process.env.RUN_MIGRATIONS === "1") {
      const applied = await applyMigrations(db);
      if (applied.length) console.log(`database migrations applied: ${applied.join(", ")}`);
    }
    return new PostgresRepository(db, tx, () => pool.end());
  }
  return new LocalJsonRepository(dataFile);
}
