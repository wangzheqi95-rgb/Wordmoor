import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { applyMigrations } from "../src/repo/factory.js";
import type { SqlClient } from "../src/repo/postgresRepo.js";

describe("applyMigrations", () => {
  it("applies each migration once, so it is safe on every restart", async () => {
    const db = new PGlite();
    // like pg's pool.query: no params = simple protocol, which runs a whole file of statements
    const client: SqlClient = {
      query: (async (sql: string, params?: unknown[]) => {
        if (params?.length) return db.query(sql, params);
        const r = await db.exec(sql);
        return r[r.length - 1] ?? { rows: [] };
      }) as never,
    };
    const first = await applyMigrations(client);
    expect(first.length).toBeGreaterThanOrEqual(2);
    expect(await applyMigrations(client)).toEqual([]);
    const rows = (await db.query<{ n: number }>("select count(*)::int as n from schema_migrations")).rows;
    expect(rows[0]!.n).toBe(first.length);
    await db.close();
  });
});
