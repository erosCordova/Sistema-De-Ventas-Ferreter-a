import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import type { SessionUser } from "@/core/auth";
import { createUser } from "@/services/auth.service";
import { createProduct, getProduct, updateProduct } from "@/services/products.service";
import { createSupplier, setSupplierProducts } from "@/services/suppliers.service";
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
  supplierId = (await createSupplier(supplierSchema.parse({ name: "Distribuidora", ruc: "20123456789" }))).id;
  productId = (await createProduct({ sku: "CEM-001", name: "Cemento", category: "Cemento", unit: "BOL", price: 30, minStock: 5, active: true, supplierId })).id;
});

describe("órdenes de compra", () => {
  it("solo admite productos que ofrece el proveedor", async () => {
    const other = (await createSupplier(supplierSchema.parse({ name: "Otro proveedor", ruc: "20999999999" }))).id;
    const loose = (await createProduct({ sku: "CLA-001", name: "Clavos", category: "Clavos", unit: "KG", price: 8, minStock: 0, active: true })).id;
    const order = (id: number, supplier: number) =>
      createPurchaseOrder(purchaseOrderSchema.parse({ supplierId: supplier, items: [{ productId: id, quantity: 1, unitCost: 1 }] }), admin);

    await expect(order(loose, supplierId)).rejects.toThrow("no ofrece");
    await expect(order(productId, other)).rejects.toThrow("no ofrece");

    // La asignación en bloque deja exactamente los marcados y mueve los de otro.
    await setSupplierProducts(other, [loose, productId]);
    expect((await getProduct(productId)).supplierId).toBe(other);
    await setSupplierProducts(other, []);
    expect((await getProduct(loose)).supplierId).toBeNull();

    await updateProduct(productId, { supplierId });
    expect((await getProduct(productId)).supplierId).toBe(supplierId);
  });

  it("no suma stock hasta recibir y no permite recibir dos veces", async () => {
    const input = purchaseOrderSchema.parse({ supplierId, items: [{ productId, quantity: 10, unitCost: 20 }] });
    const order = await createPurchaseOrder(input, admin);
    expect(order.number).toBe("OC-000001");
    expect((await getProduct(productId)).stock).toBe(0);

    const receive = purchaseOrderActionSchema.parse({ action: "recepcionar", items: [{ productId, quantity: 10 }] });
    await updatePurchaseOrder(order.id, receive, admin);
    expect(await getProduct(productId)).toMatchObject({ stock: 10, cost: 20 });
    await expect(updatePurchaseOrder(order.id, receive, admin)).rejects.toThrow(/ya está recibida/);

    const [listed] = await listPurchaseOrders();
    expect(listed).toMatchObject({ status: "recibida", total: 236 });
    expect(listed.items).toEqual([expect.objectContaining({ quantity: 10, receivedQuantity: 10 })]);
  });

  it("suma solo lo que llegó y deja pendiente lo demás", async () => {
    const second = (await createProduct({ sku: "FIE-001", name: "Fierro", category: "Fierro", unit: "VAR", price: 40, minStock: 0, active: true, supplierId })).id;
    const before = (await getProduct(productId)).stock;
    const order = await createPurchaseOrder(
      purchaseOrderSchema.parse({ supplierId, items: [{ productId, quantity: 10, unitCost: 20 }, { productId: second, quantity: 5, unitCost: 30 }] }),
      admin,
    );
    const receive = (items: { productId: number; quantity: number }[], closeRest = false) =>
      updatePurchaseOrder(order.id, purchaseOrderActionSchema.parse({ action: "recepcionar", items, closeRest }), admin);
    const listed = async () => (await listPurchaseOrders()).find((item) => item.id === order.id)!;

    await expect(receive([{ productId, quantity: 0 }])).rejects.toThrow("Marca al menos");
    await expect(receive([{ productId, quantity: 11 }])).rejects.toThrow("más de lo que falta");
    await expect(receive([{ productId, quantity: 1 }, { productId: 999_999, quantity: 1 }])).rejects.toThrow("más de lo que falta");
    // Nada de lo anterior dejó rastro.
    expect((await getProduct(productId)).stock).toBe(before);
    expect((await listed()).items.map((item) => item.receivedQuantity)).toEqual([0, 0]);

    await receive([{ productId, quantity: 4 }]);
    expect((await getProduct(productId)).stock).toBe(before + 4);
    expect((await getProduct(second)).stock).toBe(0);
    expect((await listed()).status).toBe("parcial");
    await expect(updatePurchaseOrder(order.id, purchaseOrderActionSchema.parse({ action: "anular" }), admin)).rejects.toThrow("ciérrala");

    await receive([{ productId, quantity: 6 }, { productId: second, quantity: 2 }]);
    expect((await listed()).status).toBe("parcial");
    expect((await getProduct(second)).stock).toBe(2);

    await updatePurchaseOrder(order.id, purchaseOrderActionSchema.parse({ action: "cerrar" }), admin);
    expect(await listed()).toMatchObject({ status: "recibida" });
    expect((await listed()).items.map((item) => item.receivedQuantity)).toEqual([10, 2]);
    expect((await getProduct(second)).stock).toBe(2);
    await expect(receive([{ productId: second, quantity: 1 }])).rejects.toThrow(/ya está recibida/);
  });

  it("puede cerrar la orden al recibir si lo demás no va a llegar", async () => {
    const order = await createPurchaseOrder(purchaseOrderSchema.parse({ supplierId, items: [{ productId, quantity: 8, unitCost: 20 }] }), admin);
    await expect(updatePurchaseOrder(order.id, purchaseOrderActionSchema.parse({ action: "cerrar" }), admin)).rejects.toThrow("anúlala");
    const action = purchaseOrderActionSchema.parse({ action: "recepcionar", items: [{ productId, quantity: 3 }], closeRest: true });
    await updatePurchaseOrder(order.id, action, admin);
    const listed = (await listPurchaseOrders()).find((item) => item.id === order.id)!;
    expect(listed).toMatchObject({ status: "recibida" });
    expect(listed.items[0].receivedQuantity).toBe(3);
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
