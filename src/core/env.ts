/**
 * Lectura centralizada de variables de entorno.
 * Ninguna credencial se escribe en el código: todo llega por entorno.
 */

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

const databaseUrl = (process.env.DATABASE_URL ?? "").trim();

export const env = {
  /** Cadena de conexión PostgreSQL. Si está vacía (o empieza con pglite:),
   *  se usa PGlite en `.data/` para desarrollo local sin servidor. */
  databaseUrl,
  usePglite: databaseUrl === "" || databaseUrl.startsWith("pglite:"),
  pgliteDir: process.env.PGLITE_DIR || ".data/pglite",
  jwtSecret: process.env.JWT_SECRET || "kardex-desarrollo-cambiar-en-produccion",
  jwtIssuer: "kardex",
  tokenTtl: process.env.JWT_TTL || "12h",
  corsOrigins: splitList(process.env.CORS_ORIGIN),
  autoSetup: (process.env.KARDEX_AUTO_SETUP ?? "true").toLowerCase() !== "false",
  seedDemo: (process.env.KARDEX_SEED_DEMO ?? "true").toLowerCase() !== "false",
  isProduction: process.env.NODE_ENV === "production",
};

export const IGV_RATE = 0.18;
