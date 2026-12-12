/** Carga las listas de FADINFER como productos. Volver a ejecutarla no duplica nada. */
import { inArray } from "drizzle-orm";
import { getDb } from "@/db/client";
import { kardexMovements, productListings, products } from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { CATALOG, boxQuantity, productName } from "@/core/catalog/fadinfer";
import { netFromGross } from "@/core/list-price";
import { round2, round4 } from "@/core/money";

const ITEMS = CATALOG.flatMap((family) => family.variants.map((variant) => ({ family, variant })));
const SKUS = ITEMS.map((item) => item.variant.sku);

export type CatalogStatus = { total: number; loaded: number };

export async function catalogStatus(): Promise<CatalogStatus> {
  const db = await getDb();
  const rows = await db.select({ sku: products.sku }).from(products).where(inArray(products.sku, SKUS));
  return { total: ITEMS.length, loaded: rows.length };
}

export type CatalogImportInput = {
  /** Recargo sobre el precio de lista, en porcentaje. */
  marginPercent: number;
  /** Stock con el que arranca cada producto nuevo. */
  initialStock: number;
};

export async function importCatalog(
  input: CatalogImportInput,
  user: SessionUser,
): Promise<{ created: number; skipped: number }> {
  const db = await getDb();
  const factor = 1 + input.marginPercent / 100;

  return db.transaction(async (tx) => {
    const existing = await tx.select({ sku: products.sku }).from(products).where(inArray(products.sku, SKUS));
    const known = new Set(existing.map((row) => row.sku));
    const pending = ITEMS.filter((item) => !known.has(item.variant.sku));
    if (pending.length === 0) return { created: 0, skipped: ITEMS.length };

    const prepared = pending.map(({ family, variant }) => {
      const gross = round2(variant.price * factor);
      const box = boxQuantity(family.unit, variant);
      return {
        family,
        variant,
        gross,
        box,
        boxGross: box === null ? null : round2(variant.boxPrice! * factor),
        // Con recargo, la lista es el costo de compra; sin recargo el costo se desconoce.
        cost: input.marginPercent > 0 ? round4(netFromGross(variant.price)) : 0,
      };
    });

    const inserted = await tx
      .insert(products)
      .values(
        prepared.map((item) => ({
          sku: item.variant.sku,
          name: productName(item.family, item.variant),
          category: item.family.category,
          unit: item.family.unit,
          price: String(round2(netFromGross(item.gross))),
          cost: String(item.cost),
          stock: input.initialStock,
        })),
      )
      .returning({ id: products.id, sku: products.sku });
    const idBySku = new Map(inserted.map((row) => [row.sku, row.id]));

    await tx.insert(productListings).values(
      prepared.map((item) => ({
        productId: idBySku.get(item.variant.sku)!,
        family: item.family.title,
        variant: item.variant.label,
        minQuantity: item.variant.min ?? 1,
        grossPrice: String(item.gross),
        boxQuantity: item.box,
        boxGrossPrice: item.boxGross === null ? null : String(item.boxGross),
      })),
    );

    if (input.initialStock > 0) {
      await tx.insert(kardexMovements).values(
        prepared.map((item) => ({
          productId: idBySku.get(item.variant.sku)!,
          kind: "entrada" as const,
          reason: "Inventario inicial",
          quantity: input.initialStock,
          balance: input.initialStock,
          unitCost: String(item.cost),
          totalValue: String(round2(input.initialStock * item.cost)),
          referenceType: "inventario" as const,
          referenceId: null,
          userId: user.id,
        })),
      );
    }

    return { created: prepared.length, skipped: ITEMS.length - prepared.length };
  });
}
