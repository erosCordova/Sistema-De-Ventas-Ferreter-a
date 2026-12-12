import { beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import type { SessionUser } from "@/core/auth";
import { groupContacts } from "@/core/customers";
import { grossLines } from "@/core/money";
import { readReceiptToken, receiptToken } from "@/core/receipt-link";
import { toCsv } from "@/lib/csv";
import { createUser } from "@/services/auth.service";
import { listCustomers } from "@/services/customers.service";
import { actOnOrder, createOrder, listOrders } from "@/services/orders.service";
import { adjustStock, createProduct } from "@/services/products.service";
import { getPublicReceipt } from "@/services/receipts.service";
import { getReport } from "@/services/reports.service";
import { createReturn } from "@/services/returns.service";
import { createSale } from "@/services/sales.service";
import { saveSettings } from "@/services/store.service";
import { returnSchema, saleSchema } from "@/schemas/commerce";
import { orderActionSchema, orderCreateSchema, storeSettingsSchema } from "@/schemas/store";

/** Comprobante compartible, clientes y reportes sobre las mismas ventas. */

let admin: SessionUser;
let firstSale: Awaited<ReturnType<typeof createSale>>;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Database;
  setDb(db);
  for (const statement of DDL_STATEMENTS) await db.execute(sql.raw(statement));
  const user = await createUser({ name: "Admin", email: "admin@test.pe", password: "secreto123", role: "admin", active: true });
  admin = { id: user.id, name: user.name, email: user.email, role: "admin" };
  await saveSettings(storeSettingsSchema.parse({
    enabled: true, storeName: "Prueba", whatsapp: "987654321", yapeNumber: "987654321", plinNumber: "",
    payeeName: "Titular", bankAccount: "", codEnabled: true, deliveryEnabled: true, deliveryFee: 8,
    freeDeliveryFrom: 0, deliveryArea: "", pickupAddress: "", about: "", openingHours: "",
    businessName: "", ruc: "", businessAddress: "",
  }));

  const product = async (sku: string, price: number, cost: string) => {
    const created = await createProduct({ sku, name: `Producto ${sku}`, category: "General", unit: "UND", price, minStock: 0, active: true });
    await db.update(schema.products).set({ cost }).where(eq(schema.products.id, created.id));
    await adjustStock(created.id, 20, "Ingreso de prueba", admin);
    return created.id;
  };
  const withCost = await product("CON-001", 25, "15");
  const withoutCost = await product("SIN-001", 10, "0");

  firstSale = await createSale(
    saleSchema.parse({ customerName: "Ana Torres", customerDoc: "12345678", method: "efectivo", items: [{ productId: withCost, quantity: 4 }] }),
    admin,
  );
  await createSale(saleSchema.parse({ method: "yape", items: [{ productId: withoutCost, quantity: 1 }] }), admin);
  await createOrder(orderCreateSchema.parse({
    customerName: "Ana Torres", customerPhone: "912345678", customerDoc: "12345678", deliveryType: "recojo",
    paymentMethod: "yape", paymentRef: "001234", acceptPrivacy: true, items: [{ productId: withCost, quantity: 2 }],
  }));
  const [order] = await listOrders();
  await actOnOrder(order.id, orderActionSchema.parse({ action: "confirmar" }), admin);
  await createReturn(
    returnSchema.parse({ type: "venta", referenceId: firstSale.id, reason: "Cambio de medida", items: [{ productId: withCost, quantity: 1 }] }),
    admin,
  );
});

describe("comprobante compartible", () => {
  it("solo abre con la firma correcta", async () => {
    expect(readReceiptToken(receiptToken(7))).toBe(7);
    const signature = receiptToken(7).split(".")[1];
    expect(readReceiptToken(`8.${signature}`)).toBeNull();
    expect(readReceiptToken("7")).toBeNull();
    await expect(getPublicReceipt(`${firstSale.id}.${"A".repeat(22)}`)).rejects.toThrow(/No encontramos/);
  });

  it("muestra líneas que suman lo cobrado y lo devuelto", async () => {
    const receipt = await getPublicReceipt(firstSale.receiptToken);
    expect(receipt.number).toBe(firstSale.number);
    expect(receipt.total).toBe(118);
    expect(receipt.lines).toEqual([{ name: "Producto CON-001", unit: "UND", quantity: 4, amount: 118 }]);
    expect(receipt.refunded).toBe(29.5);
  });

  it("ajusta los céntimos en la línea mayor", () => {
    expect(grossLines([25.42], 30)).toEqual([30]);
    expect(grossLines([], 0)).toEqual([]);
  });
});

describe("clientes", () => {
  it("junta caja y tienda en línea por el DNI", async () => {
    const { customers, anonymousSales, anonymousTotal } = await listCustomers();
    expect(customers).toHaveLength(1);
    expect(customers[0]).toMatchObject({ name: "Ana Torres", doc: "12345678", phone: "912345678", purchases: 2, total: 147.5, openOrders: 1 });
    expect(customers[0].history.map((entry) => entry.channel).sort()).toEqual(["caja", "linea"]);
    expect([anonymousSales, anonymousTotal]).toEqual([1, 11.8]);
  });

  it("no une dos documentos que comparten celular", () => {
    const [first, second, phoneOnly, anonymous] = groupContacts([
      { name: "Ana", doc: "11111111", phone: "900000000", email: null },
      { name: "Luis", doc: "22222222", phone: "900000000", email: null },
      { name: "Ana", doc: null, phone: "900000000", email: null },
      { name: "Cliente varios", doc: null, phone: null, email: null },
    ]);
    expect(first).not.toBe(second);
    expect(phoneOnly).toBe(first);
    expect(anonymous).toBe(-1);
  });
});

describe("reportes", () => {
  it("descuenta lo devuelto y separa caja de tienda", async () => {
    const report = await getReport();
    expect(report.summary).toMatchObject({
      salesCount: 3, gross: 188.8, refunded: 29.5, net: 159.3, profit: 60, unitsWithoutCost: 1,
      onlineCount: 1, onlineTotal: 59, counterCount: 2, counterTotal: 100.3,
    });
    expect(report.byMethod).toEqual([
      { method: "efectivo", count: 1, total: 88.5 },
      { method: "yape", count: 2, total: 70.8 },
    ]);
    expect(report.series).toHaveLength(30);
    expect(report.series.at(-1)).toMatchObject({ total: 159.3, count: 3 });
    expect(report.topProducts[0]).toMatchObject({ sku: "CON-001", units: 5, total: 147.5, profit: 50 });
  });

  it("rechaza periodos imposibles", async () => {
    await expect(getReport("2026-05-02", "2026-05-01")).rejects.toThrow(/posterior/);
    await expect(getReport("2020-01-01", "2026-01-01")).rejects.toThrow(/un año/);
  });

  it("no deja fórmulas en el CSV", () => {
    expect(toCsv([["=1+1", 'a"b', 5]])).toBe('﻿\'=1+1,"a""b",5\r\n');
  });
});
