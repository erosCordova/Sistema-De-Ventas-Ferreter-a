import { sql } from "drizzle-orm";
import { env } from "@/core/env";
import { createUser } from "@/services/auth.service";
import { users } from "@/db/schema";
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
 * Crea una única cuenta administradora en una base vacía cuando Render entrega
 * INITIAL_ADMIN_EMAIL e INITIAL_ADMIN_PASSWORD. No crea vendedores ni datos demo.
 */
async function ensureInitialAdmin(): Promise<boolean> {
  if (!env.initialAdminEmail || !env.initialAdminPassword) return false;

  const db = await getDb();
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  if ((row?.count ?? 0) > 0) return false;

  await createUser({
    name: env.initialAdminName || "Administrador",
    email: env.initialAdminEmail,
    password: env.initialAdminPassword,
    role: "admin",
    active: true,
  });
  return true;
}

/**
 * Garantiza el esquema al primer request (Render y Vercel no ejecutan
 * migraciones) y aplica únicamente la inicialización permitida para el entorno.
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
  if (env.isProduction) {
    if (env.usePglite || !env.databaseUrl) {
      throw new Error("DATABASE_URL debe apuntar a PostgreSQL en producción; PGlite está reservado para desarrollo.");
    }
    if (env.jwtSecret.length < 32) {
      throw new Error("JWT_SECRET debe tener al menos 32 caracteres en producción.");
    }
  }

  const db = await getDb();
  lastError = undefined;

  if (!env.autoSetup) {
    // Cuando el auto-setup está desactivado, no se ejecuta DDL:
    // se comprueba que el esquema completo ya fue instalado manualmente.
    try {
      await db.execute(sql`
        select 1
        from users, products, suppliers, sales, purchases, returns,
             purchase_items, sale_items, return_items, cash_movements, kardex_movements
        limit 0
      `);
    } catch (error) {
      throw new Error(
        `KARDEX_AUTO_SETUP=false: el esquema PostgreSQL debe existir antes de iniciar la API. ${messageOf(error)}`,
      );
    }

    schemaReady = true;
    await ensureInitialAdmin();
    return;
  }

  for (const statement of DDL_STATEMENTS) {
    try {
      await db.execute(sql.raw(statement));
    } catch (error) {
      if (isAlreadyExists(error)) continue;
      throw error;
    }
  }
  schemaReady = true;

  try {
    await ensureInitialAdmin();
  } catch (error) {
    // Dos instancias podrían arrancar simultáneamente; la restricción única
    // de correo evita duplicados y el siguiente request podrá reintentar.
    if (!isAlreadyExists(error)) throw error;
  }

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
 * Usa { wait: true } (o /api/health?full=1) para esperar el resultado.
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
