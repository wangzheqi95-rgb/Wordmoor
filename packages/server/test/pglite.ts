import { PGlite } from "@electric-sql/pglite";
import { migrationSql } from "../src/repo/factory.js";
import { PostgresRepository, type SqlClient } from "../src/repo/postgresRepo.js";

/** A Postgres repository on an in-memory PGlite database with all migrations applied. */
export async function pgliteRepo(): Promise<{ repo: PostgresRepository; db: PGlite }> {
  const db = new PGlite();
  for (const sql of migrationSql()) await db.exec(sql);
  const client: SqlClient = { query: (sql, params) => db.query(sql, params as unknown[]) as never };
  // PGlite is single-connection: serialise transactions.
  let chain: Promise<unknown> = Promise.resolve();
  const tx = <T>(fn: (c: SqlClient) => Promise<T>): Promise<T> => {
    const run = chain.then(() => db.transaction((t) => fn({ query: (sql, params) => t.query(sql, params as unknown[]) as never })));
    chain = run.catch(() => {});
    return run as Promise<T>;
  };
  return { repo: new PostgresRepository(client, tx, () => db.close()), db };
}
