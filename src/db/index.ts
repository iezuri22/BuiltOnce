import "server-only";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

declare global {
  var __builtonceDb: Promise<DB> | undefined;
}

/**
 * Production: Postgres (Neon, Supabase, anything) via DATABASE_URL.
 * Local dev with no DATABASE_URL: an embedded PGlite database in ./.data,
 * so the whole platform runs with zero setup.
 * Migrations in ./drizzle run once per process on first use.
 */
async function connect(): Promise<DB> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    const client = postgres(url, { prepare: false, max: 5 });
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS });
    return db as unknown as DB;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  const client = new PGlite(dir === "memory" ? undefined : dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as DB;
}

export function getDb(): Promise<DB> {
  if (!globalThis.__builtonceDb) {
    globalThis.__builtonceDb = connect().catch((err) => {
      globalThis.__builtonceDb = undefined;
      throw err;
    });
  }
  return globalThis.__builtonceDb;
}

export { schema };
