import { mkdirSync } from "node:fs";
import path from "node:path";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/core/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

let instance: Database | null = null;
let initializing: Promise<Database> | null = null;

/**
 * Crea la conexión. En producción (Render / Vercel) usa `DATABASE_URL` con
 * node-postgres. En desarrollo local, si no hay PostgreSQL disponible, cae a
 * PGlite (Postgres en WASM) para poder trabajar sin servidor externo.
 */
async function createDatabase(): Promise<Database> {
  if (env.usePglite) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
    const directory = path.isAbsolute(env.pgliteDir)
      ? env.pgliteDir
      : path.join(process.cwd(), env.pgliteDir);
    mkdirSync(directory, { recursive: true });
    const client = new PGlite(directory);
    return drizzlePglite(client, { schema }) as unknown as Database;
  }

  const pool = new Pool({
    connectionString: env.databaseUrl,
    max: Number(process.env.PG_POOL_MAX ?? 5),
    ssl: /localhost|127\.0\.0\.1/.test(env.databaseUrl)
      ? undefined
      : { rejectUnauthorized: false },
  });
  return drizzle(pool, { schema });
}

export async function getDb(): Promise<Database> {
  if (instance) return instance;
  if (!initializing) {
    initializing = createDatabase().then((db) => {
      instance = db;
      return db;
    });
  }
  return initializing;
}

/** Inyección de dependencias para pruebas (PGlite / transacciones aisladas). */
export function setDb(db: Database): void {
  instance = db;
  initializing = Promise.resolve(db);
}

export { schema };
