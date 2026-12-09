/**
 * Configuración de pruebas (Vitest).
 * Cada archivo de prueba crea su propia base PGlite en memoria.
 */
process.env.TZ = "UTC";
process.env.JWT_SECRET = "secreto-de-pruebas";
process.env.KARDEX_SEED_DEMO = "false";
