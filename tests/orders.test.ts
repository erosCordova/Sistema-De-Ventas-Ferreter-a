import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import type { SessionUser } from "@/core/auth";
import { createUser } from "@/services/auth.service";
import { createProduct, adjustStock, getProduct } from "@/services/products.service";
import { listCashMovements } from "@/services/cash.service";
import { createPromotion, getCatalogue, saveSettings } from "@/services/store.service";
import { actOnOrder, createOrder, getPublicOrder, listOrders } from "@/services/orders.service";
import { orderActionSchema, orderCreateSchema, promotionSchema } from "@/schemas/store";

/** Recorre un pedido en línea de punta a punta sobre Postgres (PGlite). */

let admin: SessionUser;
let productId: number;

const settings = {
  enabled: true,
  storeName: "Ferretería de prueba",
  whatsapp: "987654321",
  yapeNumber: "987654321",
  plinNumber: "",
  payeeName: "Titular",
  bankAccount: "",
  codEnabled: true,
  deliveryEnabled: true,
  deliveryFee: 8,
  freeDeliveryFrom: 150,
  deliveryArea: "",
  pickupAddress: "",
  about: "",
  openingHours: "",
  businessName: "",
  ruc: "",
  businessAddress: "",
};

const order = (extra: Record<string, unknown> = {}) =>
  orderCreateSchema.parse({
    customerName: "Cliente de prueba",
    customerPhone: "912345678",
    deliveryType: "delivery",
    address: "Jr. Los Pinos 456",
    paymentMethod: "yape",
    paymentRef: "001234",
    acceptPrivacy: true,
    items: [{ productId, quantity: 3 }],
    ...extra,
  });

const act = (id: number, action: string, extra: Record<string, unknown> = {}) =>
  actOnOrder(id, orderActionSchema.parse({ action, ...extra }), admin);

const orderId = async (number: string) => (await listOrders()).find((o) => o.number === number)!.id;

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema }) as unknown as Database;
  setDb(db);
  for (const statement of DDL_STATEMENTS) await db.execute(sql.raw(statement));

  const user = await createUser({ name: "Admin", email: "admin@test.pe", password: "secreto123", role: "admin", active: true });
  admin = { id: user.id, name: user.name, email: user.email, role: "admin" };
  const product = await createProduct({ sku: "CEM-001", name: "Cemento", category: "Cemento", unit: "BOL", price: 25, minStock: 2, active: true });
  productId = product.id;
  await adjustStock(productId, 10, "Ingreso inicial de prueba", admin);
});

describe("pedidos en línea", () => {
  it("no recibe pedidos con la tienda cerrada", async () => {
    expect((await getCatalogue()).products).toHaveLength(0);
    await expect(createOrder(order())).rejects.toThrow(/no está recibiendo/);
  });

  it("publica el catálogo sin costos", async () => {
    await saveSettings(settings);
    const [product] = (await getCatalogue()).products;
    expect(product.available).toBe(10);
    expect(product).not.toHaveProperty("cost");
  });

  it("reserva stock sin descontarlo y luego cobra al confirmar", async () => {
    const receipt = await createOrder(order());
    expect(receipt.total).toBe(96.5);
    expect((await getCatalogue()).products[0].available).toBe(7);
    expect((await getProduct(productId)).stock).toBe(10);
    await expect(createOrder(order({ items: [{ productId, quantity: 8 }] }))).rejects.toThrow(/Solo quedan 7/);

    const id = await orderId(receipt.number);
    await act(id, "confirmar");
    expect((await getProduct(productId)).stock).toBe(7);
    expect((await getCatalogue()).products[0].available).toBe(7);
    const amounts = (await listCashMovements()).map((movement) => movement.amount).sort((a, b) => a - b);
    expect(amounts).toEqual([8, 88.5]);
    expect((await getPublicOrder(receipt.token)).saleNumber).toMatch(/^B001-/);

    await expect(act(id, "confirmar")).rejects.toThrow(/cambió de estado/);
    await expect(act(id, "cancelar", { reason: "Cliente desistió" })).rejects.toThrow(/devolución/);
  });

  it("cobra la contraentrega recién al entregar", async () => {
    const receipt = await createOrder(order({ paymentMethod: "contraentrega", paymentRef: "", cashTendered: 100 }));
    const id = await orderId(receipt.number);
    await act(id, "confirmar");
    await act(id, "preparar");
    await act(id, "despachar");
    expect((await getProduct(productId)).stock).toBe(7);
    await act(id, "entregar", { collectedWith: "efectivo" });
    expect((await getProduct(productId)).stock).toBe(4);
  });

  it("libera la reserva al cancelar", async () => {
    const receipt = await createOrder(order());
    expect((await getCatalogue()).products[0].available).toBe(1);
    await act(await orderId(receipt.number), "cancelar", { reason: "Pago no recibido" });
    expect((await getCatalogue()).products[0].available).toBe(4);
  });

  it("limita la promoción al celular elegido", async () => {
    await createPromotion(promotionSchema.parse({ code: "obra10", percent: 10, phone: "912345678" }));
    await expect(createOrder(order({ promoCode: "OBRA10", customerPhone: "999999999" }))).rejects.toThrow(/código/);
    const receipt = await createOrder(order({ promoCode: "OBRA10", items: [{ productId, quantity: 1 }] }));
    expect(receipt.total).toBe(34.55);
  });
});
