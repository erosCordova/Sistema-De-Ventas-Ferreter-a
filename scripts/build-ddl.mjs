#!/usr/bin/env node
/**
 * Convierte la migración SQL de drizzle-kit en un módulo TypeScript
 * (`src/db/generated/ddl.ts`) para poder aplicarla en runtime: Render y Vercel
 * no ejecutan comandos de migración, así que el esquema se asegura al arrancar.
 *
 * Uso:  npm run db:ddl
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const drizzleDir = path.join(root, "drizzle");
const files = readdirSync(drizzleDir)
  .filter((file) => file.endsWith(".sql"))
  .sort();

if (files.length === 0) {
  console.error("No hay migraciones en ./drizzle. Ejecuta primero: npx drizzle-kit generate");
  process.exit(1);
}

const statements = [];
for (const file of files) {
  const sql = readFileSync(path.join(drizzleDir, file), "utf8");
  for (const chunk of sql.split("--> statement-breakpoint")) {
    const statement = chunk.trim();
    if (statement) statements.push(statement);
  }
}

const version = createHash("sha256").update(statements.join("\n")).digest("hex").slice(0, 16);
const outDir = path.join(root, "src/db/generated");
mkdirSync(outDir, { recursive: true });

const content = `// ARCHIVO GENERADO por scripts/build-ddl.mjs — no editar a mano.
// Origen: ${files.join(", ")}
export const DDL_VERSION = ${JSON.stringify(version)};

export const DDL_STATEMENTS: string[] = ${JSON.stringify(statements, null, 2)};
`;

writeFileSync(path.join(outDir, "ddl.ts"), content, "utf8");
console.log(`✔ ${statements.length} sentencias DDL → src/db/generated/ddl.ts (versión ${version})`);
