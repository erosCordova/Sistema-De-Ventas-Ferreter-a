#!/usr/bin/env node
/**
 * Inicializa la base de datos apuntando a la propia API:
 * el arranque del backend crea el esquema y (si está vacía) carga los
 * datos demo. El endpoint de salud es idempotente, así que puedes
 * ejecutarlo tantas veces como quieras.
 *
 * Uso:
 *   npm run db:seed
 *   API_URL=https://kardex-api.onrender.com npm run db:seed
 */
const base = (process.env.API_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");

console.log(`→ Inicializando KARDEX en ${base}/api/health`);

try {
  const response = await fetch(`${base}/api/health?full=1`);
  const body = await response.json();

  if (!response.ok || body?.database?.ready !== true) {
    console.error("✖ La base de datos no está lista:", JSON.stringify(body, null, 2));
    process.exit(1);
  }

  console.log("✔ Esquema aplicado");
  console.log(
    body.database.seeded
      ? "✔ Datos de demostración cargados (usuarios, catálogo y operaciones)"
      : "• La base ya tenía datos: no se volvió a sembrar",
  );
  console.log(`• Driver: ${body.database.driver} · esquema ${body.database.schemaVersion}`);
  console.log("\nCuentas demo:");
  console.log("  admin@kardex.pe    / admin123");
  console.log("  ventas@kardex.pe   / ventas123");
  console.log("  almacen@kardex.pe  / almacen123");
} catch (error) {
  console.error("✖ No se pudo contactar la API:", error.message);
  console.error("  ¿Está corriendo el servidor? (npm run dev)");
  process.exit(1);
}
