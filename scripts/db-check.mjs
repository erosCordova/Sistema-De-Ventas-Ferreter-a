#!/usr/bin/env node
/**
 * Verifica el estado de la base de datos y del esquema.
 * Útil después de desplegar en Render para comprobar que todo arrancó bien.
 *
 * Uso:
 *   npm run db:check
 *   API_URL=https://kardex-api.onrender.com npm run db:check
 */
const base = (process.env.API_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");

const response = await fetch(`${base}/api/health?full=1`).catch((error) => {
  console.error("✖ API inaccesible:", error.message);
  process.exit(1);
});

const body = await response.json();
console.log(JSON.stringify(body, null, 2));

if (!response.ok || body?.database?.ready !== true) process.exit(1);
console.log("\n✔ Backend y base de datos operativos");
