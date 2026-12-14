import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { z } from "zod";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import { readJson } from "@/core/http";
import { userCreateSchema } from "@/schemas/user";
import { createUser, login, updateUser } from "@/services/auth.service";
import { GET as getCash } from "@/app/api/cash/route";
import { GET as getCashSummary } from "@/app/api/cash/summary/route";
import { POST as postReturn } from "@/app/api/returns/route";
import { PATCH as patchUser } from "@/app/api/users/[id]/route";

const PASSWORD = "secreto123";
const context = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });

function request(token: string, method = "GET", body?: unknown): Request {
  return new Request("http://localhost/api", {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const tokenOf = async (email: string, password = PASSWORD) => (await login({ email, password })).token;

let adminId: number;
let sellerId: number;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Database;
  setDb(db);
  for (const statement of DDL_STATEMENTS) await db.execute(sql.raw(statement));

  const make = async (email: string, role: "admin" | "vendedor" | "almacenero") =>
    (await createUser({ name: "Persona de prueba", email, password: PASSWORD, role, active: true })).id;
  adminId = await make("admin@test.pe", "admin");
  sellerId = await make("caja@test.pe", "vendedor");
  await make("almacen@test.pe", "almacenero");
});

describe("contraseñas", () => {
  const valid = (password: string) =>
    userCreateSchema.safeParse({ name: "Ana", email: "ana@test.pe", password, role: "vendedor" }).success;

  it("rechaza las cortas, las de un solo tipo y las muy usadas", () => {
    for (const weak of ["123456", "Ab12345", "12345678", "abcdefgh", "admin123", "Ferreteria123"]) {
      expect(valid(weak), weak).toBe(false);
    }
    expect(valid("Tornillo2026")).toBe(true);
  });
});

describe("permisos del personal", () => {
  it("el almacén no ve el dinero de la caja", async () => {
    const warehouse = await tokenOf("almacen@test.pe");
    expect((await getCash(request(warehouse), context())).status).toBe(403);
    expect((await getCashSummary(request(warehouse), context())).status).toBe(403);
    const seller = await tokenOf("caja@test.pe");
    expect((await getCash(request(seller), context())).status).toBe(200);
  });

  it("cada rol solo registra las devoluciones que le tocan", async () => {
    const body = (type: "venta" | "compra") => ({
      type,
      referenceId: 999,
      reason: "Prueba de permisos",
      method: "efectivo",
      items: [{ productId: 1, quantity: 1 }],
    });
    const status = async (email: string, type: "venta" | "compra") =>
      (await postReturn(request(await tokenOf(email), "POST", body(type)), context())).status;

    expect(await status("almacen@test.pe", "venta")).toBe(403);
    expect(await status("caja@test.pe", "compra")).toBe(403);
    // Con permiso se pasa el control y recién ahí falla porque el documento no existe.
    expect(await status("caja@test.pe", "venta")).toBe(404);
    expect(await status("almacen@test.pe", "compra")).toBe(404);
  });
});

describe("sesiones", () => {
  it("cambiar la contraseña deja fuera las sesiones abiertas", async () => {
    const before = await tokenOf("caja@test.pe");
    expect((await getCash(request(before), context())).status).toBe(200);

    await updateUser(sellerId, { password: "Martillo2026" });

    expect((await getCash(request(before), context())).status).toBe(401);
    const after = await tokenOf("caja@test.pe", "Martillo2026");
    expect((await getCash(request(after), context())).status).toBe(200);
    await updateUser(sellerId, { password: PASSWORD });
  });

  it("quien cambia su propia contraseña recibe una sesión nueva", async () => {
    const before = await tokenOf("admin@test.pe");
    const response = await patchUser(
      request(before, "PATCH", { password: "Alicate2026" }),
      context({ id: String(adminId) }),
    );
    const { token } = (await response.json()) as { token: string };

    expect((await getCash(request(before), context())).status).toBe(401);
    expect((await getCash(request(token), context())).status).toBe(200);
  });

  it("no deja sin administrador activo, aunque exista otro desactivado", async () => {
    await createUser({ name: "Antiguo", email: "antes@test.pe", password: PASSWORD, role: "admin", active: false });
    await expect(updateUser(adminId, { active: false })).rejects.toThrow(/al menos un administrador/);
  });
});

describe("tamaño de los envíos", () => {
  it("corta lo que pasa del tope aunque no declare su tamaño", async () => {
    const big = new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ a: "x".repeat(500) }) });
    await expect(readJson(big, z.unknown(), 100)).rejects.toThrow(/demasiado grande/);
    const small = new Request("http://localhost/api", { method: "POST", body: '{"a":1}' });
    await expect(readJson(small, z.unknown(), 100)).resolves.toEqual({ a: 1 });
  });
});
