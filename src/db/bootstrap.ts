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

function messageOf(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as { cause?: unknown }).cause;
    return cause instanceof Error ? `${error.message} (${cause.message})` : error.message;
  }
  return String(error);
}

export type DatabaseStatus = {
  ready: boolean;
  reachable: boolean;
  schemaReady: boolean;
  pending: boolean;
  seeded: boolean;
  schemaVersion: string;
  driver: "postgres" | "pglite";
  error?: string;
};

let readyPromise: Promise<void> | null = null;
let schemaReady = false;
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
      schemaReady = false;
      lastError = messageOf(error);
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
  schemaReady = true;

  if (env.seedDemo) {
    try {
      seeded = await seedDemoData();
    } catch (error) {
      // Si otra instancia sembró al mismo tiempo, el choque de unicidad es benigno.
      if (!isAlreadyExists(error)) throw error;
      seeded = true;
    }
  }
}

/**
 * Estado del backend. Por defecto NO espera a que termine la inicialización:
 * dispara el bootstrap en segundo plano y responde rápido, de modo que el
 * healthcheck de Render no expire mientras se crean las tablas y la semilla.
 * Usa `{ wait: true }` (o `/api/health?full=1`) para esperar el resultado.
 */
export async function databaseStatus(options: { wait?: boolean } = {}): Promise<DatabaseStatus> {
  const base = {
    schemaVersion: DDL_VERSION,
    driver: (env.usePglite ? "pglite" : "postgres") as "postgres" | "pglite",
  };

  if (options.wait || env.usePglite) {
    try {
      await ensureDatabase();
    } catch {
      // el error se reporta abajo
    }
  } else if (!readyPromise) {
    void ensureDatabase().catch(() => undefined);
  }

  let reachable = false;
  let probeError: string | undefined;

  try {
    const db = await getDb();
    await db.execute(sql`select 1 as ok`);
    reachable = true;
  } catch (error) {
    probeError = messageOf(error);
  }

  return {
    ...base,
    reachable,
    schemaReady,
    ready: reachable && schemaReady,
    pending: reachable && !schemaReady,
    seeded,
    error: probeError ?? lastError,
  };
}
