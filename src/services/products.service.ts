import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { kardexMovements, productListings, products, productSuppliers, suppliers, type Product } from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { badRequest, conflict, notFound } from "@/core/errors";
import { resolveUnitPrice, type ListPriceRecord } from "@/core/list-price";
import { round2, round4, toNumber } from "@/core/money";
import type { ProductInput, ProductUpdateInput } from "@/schemas/product";

export type ProductDto = {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  /** Precio sin IGV con el que se cobra: el de lista, exacto, mientras rija. */
  net: number;
  boxQuantity: number | null;
  boxNet: number | null;
  /** Medida que distingue al producto dentro de su familia. */
  variant: string | null;
  cost: number;
  stock: number;
  minStock: number;
  active: boolean;
  lowStock: boolean;
  stockValue: number;
  margin: number;
  createdAt: string;
  /** Proveedor que lo ofrece, si tiene uno asignado. */
  supplierId: number | null;
};

async function assertSupplier(supplierId: number) {
  const db = await getDb();
  const [row] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, supplierId));
  if (!row) throw notFound("Proveedor no encontrado");
}

async function saveSupplier(productId: number, supplierId: number | null) {
  const db = await getDb();
  if (supplierId === null) {
    await db.delete(productSuppliers).where(eq(productSuppliers.productId, productId));
    return;
  }
  await db
    .insert(productSuppliers)
    .values({ productId, supplierId })
    .onConflictDoUpdate({ target: productSuppliers.productId, set: { supplierId } });
}

export function toProductDto(
  row: Product,
  listing?: (ListPriceRecord & { variant: string | null }) | null,
  supplierId: number | null = null,
): ProductDto {
  const list = resolveUnitPrice(toNumber(row.price), listing);
  const price = toNumber(row.price);
  const cost = toNumber(row.cost);
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    unit: row.unit,
    price,
    net: list.net,
    boxQuantity: list.boxQuantity,
    boxNet: list.boxNet,
    variant: listing?.variant ?? null,
    cost,
    stock: row.stock,
    minStock: row.minStock,
    active: row.active,
    lowStock: row.stock <= row.minStock,
    stockValue: round2(row.stock * cost),
    margin: price > 0 ? round2(((price - cost) / price) * 100) : 0,
    createdAt: row.createdAt.toISOString(),
    supplierId,
  };
}

export type ProductFilters = {
  search?: string;
  category?: string;
  lowStock?: boolean;
  includeInactive?: boolean;
};

export async function listProducts(filters: ProductFilters = {}) {
  const db = await getDb();
  const conditions = [];

  // Cada palabra debe aparecer: «chipboard 4 x 40» encuentra la medida aunque no vaya seguida.
  for (const word of filters.search?.trim().split(/\s+/).filter(Boolean) ?? []) {
    const like = `%${word}%`;
    conditions.push(or(ilike(products.name, like), ilike(products.sku, like)));
  }
  if (filters.category) conditions.push(eq(products.category, filters.category));
  if (filters.lowStock) conditions.push(sql`${products.stock} <= ${products.minStock}`);
  if (!filters.includeInactive) conditions.push(eq(products.active, true));

  const rows = await db
    .select({ product: products, listing: productListings, supplierId: productSuppliers.supplierId })
    .from(products)
    .leftJoin(productListings, eq(productListings.productId, products.id))
    .leftJoin(productSuppliers, eq(productSuppliers.productId, products.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(products.name));

  const categories = [...new Set(rows.map((row) => row.product.category))].sort();

  return { data: rows.map((row) => toProductDto(row.product, row.listing, row.supplierId)), categories };
}

export async function getProduct(id: number): Promise<ProductDto> {
  const db = await getDb();
  const [row] = await db
    .select({ product: products, listing: productListings, supplierId: productSuppliers.supplierId })
    .from(products)
    .leftJoin(productListings, eq(productListings.productId, products.id))
    .leftJoin(productSuppliers, eq(productSuppliers.productId, products.id))
    .where(eq(products.id, id));
  if (!row) throw notFound("Producto no encontrado");
  return toProductDto(row.product, row.listing, row.supplierId);
}

export async function createProduct(input: ProductInput): Promise<ProductDto> {
  const db = await getDb();
  const [existing] = await db.select({ id: products.id }).from(products).where(eq(products.sku, input.sku));
  if (existing) throw conflict(`El SKU ${input.sku} ya está registrado`);
  if (input.supplierId) await assertSupplier(input.supplierId);

  const [row] = await db
    .insert(products)
    .values({
      sku: input.sku.toUpperCase(),
      name: input.name,
      category: input.category,
      unit: input.unit,
      price: String(round2(input.price)),
      cost: "0",
      stock: 0,
      minStock: input.minStock,
      active: input.active ?? true,
    })
    .returning();

  if (input.supplierId) await saveSupplier(row.id, input.supplierId);
  return getProduct(row.id);
}

export async function updateProduct(id: number, input: ProductUpdateInput): Promise<ProductDto> {
  const db = await getDb();
  const [current] = await db.select().from(products).where(eq(products.id, id));
  if (!current) throw notFound("Producto no encontrado");

  if (input.sku && input.sku.toUpperCase() !== current.sku) {
    const [duplicated] = await db
      .select({ id: products.id })
      .from(products)
      .where(eq(products.sku, input.sku.toUpperCase()));
    if (duplicated) throw conflict(`El SKU ${input.sku} ya está registrado`);
  }

  if (input.supplierId) await assertSupplier(input.supplierId);

  await db
    .update(products)
    .set({
      sku: input.sku ? input.sku.toUpperCase() : current.sku,
      name: input.name ?? current.name,
      category: input.category ?? current.category,
      unit: input.unit ?? current.unit,
      price: input.price !== undefined ? String(round2(input.price)) : current.price,
      minStock: input.minStock ?? current.minStock,
      active: input.active ?? current.active,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id));

  if (input.supplierId !== undefined) await saveSupplier(id, input.supplierId);
  return getProduct(id);
}

/** Ajuste de inventario con motivo: deja traza obligatoria en el Kardex. */
export async function adjustStock(
  id: number,
  quantity: number,
  reason: string,
  user: SessionUser,
): Promise<ProductDto> {
  const db = await getDb();

  return db.transaction(async (tx) => {
    const [product] = await tx.select().from(products).where(eq(products.id, id)).for("update");
    if (!product) throw notFound("Producto no encontrado");

    const newStock = product.stock + quantity;
    if (newStock < 0) {
      throw badRequest(`El ajuste dejaría el stock en negativo (actual: ${product.stock})`);
    }

    const cost = toNumber(product.cost);
    const [updated] = await tx
      .update(products)
      .set({ stock: newStock, updatedAt: new Date() })
      .where(eq(products.id, id))
      .returning();

    await tx.insert(kardexMovements).values({
      productId: id,
      kind: quantity > 0 ? "entrada" : "salida",
      reason: `Ajuste: ${reason}`,
      quantity,
      balance: newStock,
      unitCost: String(round4(cost)),
      totalValue: String(round2(newStock * cost)),
      referenceType: "ajuste",
      referenceId: null,
      userId: user.id,
    });

    return toProductDto(updated);
  });
}

export async function listCategories(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.selectDistinct({ category: products.category }).from(products).orderBy(asc(products.category));
  return rows.map((row) => row.category);
}

export async function recentKardex(limit = 8) {
  const db = await getDb();
  const rows = await db
    .select({
      id: kardexMovements.id,
      kind: kardexMovements.kind,
      reason: kardexMovements.reason,
      quantity: kardexMovements.quantity,
      balance: kardexMovements.balance,
      createdAt: kardexMovements.createdAt,
      productName: products.name,
    })
    .from(kardexMovements)
    .innerJoin(products, eq(products.id, kardexMovements.productId))
    .orderBy(desc(kardexMovements.id))
    .limit(limit);

  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}
