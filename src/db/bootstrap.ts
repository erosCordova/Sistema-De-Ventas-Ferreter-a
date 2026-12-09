import { sql } from "drizzle-orm";
import { env } from "@/core/env";
import { getDb } from "./client";
import { DDL_STATEMENTS, DDL_VERSION } from "./generated/ddl";
import { seedDemoData } from "./seed";

type ErrorLike = { code?: string; message?: string; cause?: { code?: string; message?: string } };

/** Códigos PostgreSQL de "ya existe": la instalación es idempotente. */
const ALREADY_EXISTS = new Set(["42P07", "42710", "42723", "42P06", "42701", "42P16", "23505"]);

function isAlreadyExists(error: unknown): boolean {
  const candidate = error as ErrorLike;
  const code = candidate?.code ?? candidate?.cause?.code;
  if (code && ALREADY_EXISTS.has(code)) return true;
  const message = candidate?.message ?? candidate?.cause?.message ?? "";
  return /already exists|duplicate (table|object|column|index|key)/i.test(message);
}

export type DatabaseStatus = {
  ready: boolean;
  schemaVersion: string;
  seeded: boolean;
  driver: "postgres" | "pglite";
  error?: string;
};

let readyPromise: Promise<void> | null = null;
let seeded = false;
let lastError: string | undefined;

/**
 * Garantiza el esquema al primer request (Render y Vercel no ejecutan
 * migraciones) y carga datos demo si la base está vacía.
 */
export function ensureDatabase(): Promise<void> {
  if (!readyPromise) {
    readyPromise = bootstrap().catch((error: unknown) => {
      readyPromise = null;
      lastError = error instanceof Error ? error.message : String(error);
      throw error;
    });
  }
  return readyPromise;
}

async function bootstrap(): Promise<void> {
  const db = await getDb();
  lastError = undefined;

  for (const statement of DDL_STATEMENTS) {
    try {
      await db.execute(sql.raw(statement));
    } catch (error) {
      if (isAlreadyExists(error)) continue;
      throw error;
    }
  }

  if (env.seedDemo) {
    try {
      seeded = await seedDemoData();
    } catch (error) {
      // Si otra instancia sembró al mismo tiempo, el choque de unicidad es benigno.
      if (!isAlreadyExists(error)) throw error;
    }
  }
}

export async function databaseStatus(): Promise<DatabaseStatus> {
  try {
    await ensureDatabase();
    return {
      ready: true,
      schemaVersion: DDL_VERSION,
      seeded,
      driver: env.usePglite ? "pglite" : "postgres",
    };
  } catch (error) {
    return {
      ready: false,
      schemaVersion: DDL_VERSION,
      seeded: false,
      driver: env.usePglite ? "pglite" : "postgres",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
