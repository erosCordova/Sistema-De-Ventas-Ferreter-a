/** Configuración de la tienda en línea, catálogo público y promociones. */
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type Database, type Transaction } from "@/db/client";
import {
  onlineOrderItems,
  onlineOrders,
  productListings,
  products,
  promotions,
  storeSettings,
} from "@/db/schema";
import { badRequest, conflict, notFound } from "@/core/errors";
import { endOfDay, parseDay } from "@/core/dates";
import { catalogImage } from "@/core/catalog/images";
import { resolveUnitPrice } from "@/core/list-price";
import { round2, toNumber } from "@/core/money";
import { OPEN_STATUSES } from "@/core/store";
import type { ListingInput, PromotionInput, StoreSettingsInput } from "@/schemas/store";
import type { Catalogue, Listing, Promo, Promotion, StoreSettings } from "@/lib/store-types";

type Executor = Database | Transaction;

const SETTINGS_ID = 1;
/** Tope que se publica para no exponer el inventario exacto. */
const MAX_PUBLIC_STOCK = 999;

const DEFAULT_SETTINGS: StoreSettings = {
  enabled: false,
  storeName: "Mi Ferretería",
  whatsapp: "",
  yapeNumber: "",
  plinNumber: "",
  payeeName: "",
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

export async function getSettings(executor?: Executor): Promise<StoreSettings> {
  const db = executor ?? (await getDb());
  const [row] = await db.select().from(storeSettings).where(eq(storeSettings.id, SETTINGS_ID));
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    enabled: row.enabled,
    storeName: row.storeName,
    whatsapp: row.whatsapp,
    yapeNumber: row.yapeNumber,
    plinNumber: row.plinNumber,
    payeeName: row.payeeName,
    bankAccount: row.bankAccount,
    codEnabled: row.codEnabled,
    deliveryEnabled: row.deliveryEnabled,
    deliveryFee: toNumber(row.deliveryFee),
    freeDeliveryFrom: toNumber(row.freeDeliveryFrom),
    deliveryArea: row.deliveryArea,
    pickupAddress: row.pickupAddress,
    about: row.about,
    openingHours: row.openingHours,
    businessName: row.businessName,
    ruc: row.ruc,
    businessAddress: row.businessAddress,
  };
}

export async function saveSettings(input: StoreSettingsInput): Promise<StoreSettings> {
  const hasPayment =
    input.codEnabled || Boolean(input.yapeNumber || input.plinNumber || input.bankAccount);
  if (input.enabled && !hasPayment) {
    throw badRequest("Activa al menos un método de pago antes de abrir la tienda");
  }

  const db = await getDb();
  const values = {
    ...input,
    deliveryFee: String(round2(input.deliveryFee)),
    freeDeliveryFrom: String(round2(input.freeDeliveryFrom)),
    updatedAt: new Date(),
  };
  await db
    .insert(storeSettings)
    .values({ id: SETTINGS_ID, ...values })
    .onConflictDoUpdate({ target: storeSettings.id, set: values });
  return getSettings();
}

/** Unidades comprometidas en pedidos abiertos que aún no se convirtieron en venta. */
export async function reservedByProduct(executor: Executor): Promise<Map<number, number>> {
  const rows = await executor
    .select({
      productId: onlineOrderItems.productId,
      quantity: sql<number>`coalesce(sum(${onlineOrderItems.quantity}), 0)::int`,
    })
    .from(onlineOrderItems)
    .innerJoin(onlineOrders, eq(onlineOrders.id, onlineOrderItems.orderId))
    .where(and(inArray(onlineOrders.status, OPEN_STATUSES), isNull(onlineOrders.saleId)))
    .groupBy(onlineOrderItems.productId);
  return new Map(rows.map((row) => [row.productId, row.quantity]));
}

/** Catálogo público: nunca incluye costos, márgenes ni stock exacto. */
export async function getCatalogue(): Promise<Catalogue> {
  const db = await getDb();
  const settings = await getSettings(db);

  if (!settings.enabled) {
    return {
      store: { ...DEFAULT_SETTINGS, storeName: settings.storeName, whatsapp: settings.whatsapp },
      categories: [],
      products: [],
    };
  }

  const rows = await db
    .select({ product: products, listing: productListings })
    .from(products)
    .leftJoin(productListings, eq(productListings.productId, products.id))
    .where(eq(products.active, true))
    .orderBy(asc(products.id));
  const reserved = await reservedByProduct(db);

  const list = rows
    .filter((row) => !row.listing?.hidden && toNumber(row.product.price) > 0)
    .map(({ product, listing }) => {
      const price = resolveUnitPrice(toNumber(product.price), listing);
      return {
        id: product.id,
        name: product.name,
        category: product.category,
        unit: product.unit,
        netPrice: price.net,
        boxQuantity: price.boxQuantity,
        boxNetPrice: price.boxNet,
        minQuantity: listing?.minQuantity ?? 1,
        family: listing?.family ?? null,
        variant: listing?.variant ?? null,
        available: Math.min(
          Math.max(product.stock - (reserved.get(product.id) ?? 0), 0),
          MAX_PUBLIC_STOCK,
        ),
        imageUrl: listing?.imageUrl || catalogImage(listing?.family ?? null, product.sku),
        description: listing?.description || null,
      };
    });

  return {
    store: settings,
    categories: [...new Set(list.map((product) => product.category))].sort(),
    products: list,
  };
}

export async function listListings(): Promise<Listing[]> {
  const db = await getDb();
  const rows = await db
    .select({ product: products, listing: productListings })
    .from(products)
    .leftJoin(productListings, eq(productListings.productId, products.id))
    .orderBy(asc(products.name));
  const reserved = await reservedByProduct(db);

  return rows.map(({ product, listing }) => ({
    productId: product.id,
    sku: product.sku,
    name: product.name,
    category: product.category,
    price: resolveUnitPrice(toNumber(product.price), listing).net,
    stock: product.stock,
    reserved: reserved.get(product.id) ?? 0,
    active: product.active,
    hidden: listing?.hidden ?? false,
    imageUrl: listing?.imageUrl ?? "",
    description: listing?.description ?? "",
  }));
}

export async function saveListing(productId: number, input: ListingInput): Promise<void> {
  const db = await getDb();
  const [product] = await db.select({ id: products.id }).from(products).where(eq(products.id, productId));
  if (!product) throw notFound("Producto no encontrado");

  const values = {
    hidden: input.hidden,
    imageUrl: input.imageUrl || null,
    description: input.description || null,
  };
  await db
    .insert(productListings)
    .values({ productId, ...values })
    .onConflictDoUpdate({ target: productListings.productId, set: values });
}

function toPromotion(row: typeof promotions.$inferSelect): Promotion {
  return {
    id: row.id,
    code: row.code,
    percent: row.percent,
    minTotal: toNumber(row.minTotal),
    phone: row.phone,
    active: row.active,
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

export async function listPromotions(): Promise<Promotion[]> {
  const db = await getDb();
  const rows = await db.select().from(promotions).orderBy(desc(promotions.id));
  return rows.map(toPromotion);
}

export async function createPromotion(input: PromotionInput): Promise<Promotion> {
  const db = await getDb();
  const [existing] = await db
    .select({ id: promotions.id })
    .from(promotions)
    .where(eq(promotions.code, input.code));
  if (existing) throw conflict(`Ya existe el código ${input.code}`);

  const day = parseDay(input.expiresOn);
  const [row] = await db
    .insert(promotions)
    .values({
      code: input.code,
      percent: input.percent,
      minTotal: String(round2(input.minTotal)),
      phone: input.phone || null,
      expiresAt: day ? endOfDay(day) : null,
    })
    .returning();
  return toPromotion(row);
}

export async function setPromotionActive(id: number, active: boolean): Promise<Promotion> {
  const db = await getDb();
  const [row] = await db.update(promotions).set({ active }).where(eq(promotions.id, id)).returning();
  if (!row) throw notFound("Promoción no encontrada");
  return toPromotion(row);
}

/**
 * Devuelve la promoción aplicable. El mensaje de error es el mismo en todos
 * los casos para no revelar qué códigos existen.
 */
export async function findPromotion(
  code: string,
  phone: string,
  executor?: Executor,
): Promise<Promo> {
  const db = executor ?? (await getDb());
  const [row] = await db
    .select()
    .from(promotions)
    .where(eq(promotions.code, code.trim().toUpperCase()));

  const expired = row?.expiresAt ? row.expiresAt.getTime() < Date.now() : false;
  if (!row || !row.active || expired || (row.phone && row.phone !== phone)) {
    throw badRequest("El código no es válido para este celular o ya venció");
  }
  return { code: row.code, percent: row.percent, minTotal: toNumber(row.minTotal) };
}
