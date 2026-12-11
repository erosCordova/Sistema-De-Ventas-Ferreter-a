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
const isProduction = process.env.NODE_ENV === "production";
const configuredJwtSecret = (process.env.JWT_SECRET ?? "").trim();

export const env = {
  /** Cadena de conexión PostgreSQL. PGlite se reserva para desarrollo y pruebas. */
  databaseUrl,
  usePglite: databaseUrl === "" || databaseUrl.startsWith("pglite:"),
  pgliteDir: process.env.PGLITE_DIR || ".data/pglite",
  jwtSecret: configuredJwtSecret || (isProduction ? "" : "kardex-development-only-secret"),
  jwtIssuer: "kardex",
  tokenTtl: process.env.JWT_TTL || "12h",
  corsOrigins: splitList(process.env.CORS_ORIGIN),
  autoSetup: (process.env.KARDEX_AUTO_SETUP ?? "true").toLowerCase() !== "false",
  // Nunca se insertan registros de demostración en una base de producción,
  // aunque alguien configure accidentalmente KARDEX_SEED_DEMO=true.
  seedDemo: !isProduction && (process.env.KARDEX_SEED_DEMO ?? "true").toLowerCase() !== "false",
  // La cuenta inicial solo se crea cuando la base no contiene ningún usuario.
  initialAdminEmail: (process.env.INITIAL_ADMIN_EMAIL ?? "").trim().toLowerCase(),
  initialAdminPassword: process.env.INITIAL_ADMIN_PASSWORD ?? "",
  initialAdminName: (process.env.INITIAL_ADMIN_NAME ?? "Administrador").trim(),
  isProduction,
};

export const IGV_RATE = 0.18;
