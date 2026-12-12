import { existsSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import type { SessionUser } from "@/core/auth";
import { CATALOG } from "@/core/catalog/fadinfer";
import { catalogImage } from "@/core/catalog/images";
import { netAt, netFromGross, resolveUnitPrice } from "@/core/list-price";
import { computeTotals } from "@/core/money";
import { createUser } from "@/services/auth.service";
import { catalogStatus, importCatalog } from "@/services/catalog-import.service";
import { createOrder, getPublicOrder } from "@/services/orders.service";
import { createReturn } from "@/services/returns.service";
import { createSale } from "@/services/sales.service";
import { getCatalogue, saveSettings } from "@/services/store.service";
import { returnSchema, saleSchema } from "@/schemas/commerce";
import { orderCreateSchema, storeSettingsSchema } from "@/schemas/store";

/** Las listas del proveedor: carga, precios con IGV exactos, precio por caja y mínimos. */

const variants = CATALOG.flatMap((family) => family.variants);
let admin: SessionUser;
let db: Database;

const published = async (sku: string) => {
  const rows = await db.select({ id: schema.products.id, sku: schema.products.sku }).from(schema.products);
  const id = rows.find((row) => row.sku === sku)!.id;
  return (await getCatalogue()).products.find((product) => product.id === id)!;
};

beforeAll(async () => {
  db = drizzle(new PGlite(), { schema }) as unknown as Database;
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
});

describe("precio de lista", () => {
  it("cobra exactamente el precio con IGV de la lista", () => {
    for (const price of [57, 7.4, 33.5, 104, 405, 5.9]) {
      expect(computeTotals(netFromGross(price)).total).toBe(price);
    }
  });

  it("aplica la caja desde su cantidad y deja de regir si cambia el precio", () => {
    const listing = { grossPrice: "7.4000", boxQuantity: 16, boxGrossPrice: "6.9000" };
    const price = resolveUnitPrice(6.27, listing);
    expect(computeTotals(netAt(price, 15) * 15).total).toBe(111);
    expect(computeTotals(netAt(price, 16) * 16).total).toBe(110.4);
    expect(resolveUnitPrice(8, listing)).toEqual({ net: 8, boxQuantity: null, boxNet: null });
  });

  it("tiene una foto para cada producto", () => {
    for (const family of CATALOG) {
      for (const variant of family.variants) {
        const image = catalogImage(family.title, variant.sku);
        expect(image && existsSync(path.join(process.cwd(), "public", image))).toBe(true);
      }
    }
  });
});

describe("carga del catálogo", () => {
  it("carga todo una sola vez", async () => {
    expect(await importCatalog({ marginPercent: 0, initialStock: 100 }, admin)).toEqual({ created: variants.length, skipped: 0 });
    expect(await importCatalog({ marginPercent: 0, initialStock: 100 }, admin)).toEqual({ created: 0, skipped: variants.length });
    expect(await catalogStatus()).toEqual({ total: variants.length, loaded: variants.length });
    expect((await getCatalogue()).products).toHaveLength(variants.length);
  });

  it("publica medidas, mínimos, foto y precio por caja", async () => {
    const rod = await published("ESR-0316-300");
    expect(computeTotals(rod.netPrice).total).toBe(57);
    expect(rod.imageUrl).toBe("/catalogo/esparrago-recto.jpg");
    expect(rod.variant).toBe('3/16" x 3"');
    const red = await published("TPV-316");
    expect(red.imageUrl).toBe("/catalogo/tarugo-rojo.jpg");
  });

  it("respeta el mínimo de compra y cobra el pedido al precio de caja", async () => {
    const listings = await db.select().from(schema.productListings);
    const boxed = listings.find((row) => row.boxQuantity !== null && row.boxQuantity <= 20)!;
    const minimum = listings.find((row) => row.minQuantity > 1)!;
    const order = (productId: number, quantity: number) =>
      orderCreateSchema.parse({
        customerName: "Cliente de prueba", customerPhone: "912345678", deliveryType: "recojo",
        paymentMethod: "yape", paymentRef: "001234", acceptPrivacy: true, items: [{ productId, quantity }],
      });

    await expect(createOrder(order(minimum.productId, minimum.minQuantity - 1))).rejects.toThrow(/se vende desde/);

    const receipt = await createOrder(order(boxed.productId, boxed.boxQuantity!));
    const expected = Math.round(Number(boxed.boxGrossPrice) * boxed.boxQuantity! * 100) / 100;
    expect((await getPublicOrder(receipt.token)).total).toBe(expected);
  });

  it("devuelve exactamente lo cobrado en caja", async () => {
    const rod = await published("ESR-0316-300");
    const sale = await createSale(saleSchema.parse({ items: [{ productId: rod.id, quantity: 10 }], method: "efectivo" }), admin);
    expect(sale.total).toBe(570);
    const giveBack = (quantity: number) =>
      createReturn(
        returnSchema.parse({ type: "venta", referenceId: sale.id, reason: "Cambio de medida", items: [{ productId: rod.id, quantity }] }),
        admin,
      );
    const partial = await giveBack(3);
    const rest = await giveBack(7);
    expect(Math.round((partial.total + rest.total) * 100) / 100).toBe(570);
  });
});
