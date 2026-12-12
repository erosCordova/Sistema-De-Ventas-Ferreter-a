import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import type { SessionUser } from "@/core/auth";
import { createUser } from "@/services/auth.service";
import { createProduct, getProduct } from "@/services/products.service";
import { createSupplier } from "@/services/suppliers.service";
import { createPurchaseOrder, listPurchaseOrders, updatePurchaseOrder } from "@/services/purchase-orders.service";
import { createComplaint, getComplaintByToken, listComplaints, replyComplaint } from "@/services/complaints.service";
import { complaintSchema } from "@/schemas/store";
import { purchaseOrderActionSchema, purchaseOrderSchema } from "@/schemas/commerce";
import { supplierSchema } from "@/schemas/supplier";

let admin: SessionUser;
let productId: number;
let supplierId: number;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Database;
  setDb(db);
  for (const statement of DDL_STATEMENTS) await db.execute(sql.raw(statement));

  const user = await createUser({ name: "Admin", email: "admin@test.pe", password: "secreto123", role: "admin", active: true });
  admin = { id: user.id, name: user.name, email: user.email, role: "admin" };
  productId = (await createProduct({ sku: "CEM-001", name: "Cemento", category: "Cemento", unit: "BOL", price: 30, minStock: 5, active: true })).id;
  supplierId = (await createSupplier(supplierSchema.parse({ name: "Distribuidora", ruc: "20123456789" }))).id;
});

describe("órdenes de compra", () => {
  it("no suma stock hasta recibir y no permite recibir dos veces", async () => {
    const input = purchaseOrderSchema.parse({ supplierId, items: [{ productId, quantity: 10, unitCost: 20 }] });
    const order = await createPurchaseOrder(input, admin);
    expect(order.number).toBe("OC-000001");
    expect((await getProduct(productId)).stock).toBe(0);

    const receive = purchaseOrderActionSchema.parse({ action: "recibir" });
    await updatePurchaseOrder(order.id, receive, admin);
    expect(await getProduct(productId)).toMatchObject({ stock: 10, cost: 20 });
    await expect(updatePurchaseOrder(order.id, receive, admin)).rejects.toThrow(/ya está recibida/);

    const [listed] = await listPurchaseOrders();
    expect(listed).toMatchObject({ status: "recibida", total: 236 });
    expect(listed.items).toHaveLength(1);
  });
});

describe("libro de reclamaciones", () => {
  it("registra, entrega la constancia por token y guarda la respuesta", async () => {
    const input = complaintSchema.parse({
      kind: "reclamo",
      name: "Cliente de prueba",
      doc: "12345678",
      address: "Jr. Los Pinos 456",
      phone: "912 345 678",
      email: "cliente@test.pe",
      itemType: "producto",
      itemDescription: "Bolsa de cemento",
      detail: "La bolsa llegó rota a la obra.",
      request: "Cambio del producto",
      acceptPrivacy: true,
    });
    const { token } = await createComplaint(input);
    const sheet = await getComplaintByToken(token);
    expect(sheet).toMatchObject({ number: "R-000001", status: "pendiente", phone: "912345678" });

    await replyComplaint(sheet.id, "Cambiamos la bolsa mañana por la mañana.");
    expect((await listComplaints())[0].status).toBe("respondido");
    await expect(getComplaintByToken("no-existe")).rejects.toThrow();
  });
});
