import { and, asc, eq, ilike, inArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { products, productSuppliers, suppliers, type Supplier } from "@/db/schema";
import { conflict, notFound } from "@/core/errors";
import type { SupplierInput, SupplierUpdateInput } from "@/schemas/supplier";

export type SupplierDto = {
  id: number;
  name: string;
  ruc: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  active: boolean;
  createdAt: string;
};

function toSupplierDto(row: Supplier): SupplierDto {
  return {
    id: row.id,
    name: row.name,
    ruc: row.ruc,
    contactName: row.contactName,
    phone: row.phone,
    email: row.email,
    address: row.address,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listSuppliers(filters: { search?: string; includeInactive?: boolean } = {}) {
  const db = await getDb();
  const conditions = [];

  if (filters.search) {
    const like = `%${filters.search}%`;
    conditions.push(or(ilike(suppliers.name, like), ilike(suppliers.ruc, like)));
  }
  if (!filters.includeInactive) conditions.push(eq(suppliers.active, true));

  const rows = await db
    .select()
    .from(suppliers)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(suppliers.name));

  return rows.map(toSupplierDto);
}

export async function createSupplier(input: SupplierInput): Promise<SupplierDto> {
  const db = await getDb();
  const [existing] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.ruc, input.ruc));
  if (existing) throw conflict("Ya existe un proveedor con ese RUC");

  const [row] = await db
    .insert(suppliers)
    .values({
      name: input.name,
      ruc: input.ruc,
      contactName: input.contactName || null,
      phone: input.phone || null,
      email: input.email || null,
      address: input.address || null,
      active: input.active ?? true,
    })
    .returning();

  return toSupplierDto(row);
}

export async function updateSupplier(id: number, input: SupplierUpdateInput): Promise<SupplierDto> {
  const db = await getDb();
  const [current] = await db.select().from(suppliers).where(eq(suppliers.id, id));
  if (!current) throw notFound("Proveedor no encontrado");

  if (input.ruc && input.ruc !== current.ruc) {
    const [duplicated] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.ruc, input.ruc));
    if (duplicated) throw conflict("Ya existe un proveedor con ese RUC");
  }

  const [row] = await db
    .update(suppliers)
    .set({
      name: input.name ?? current.name,
      ruc: input.ruc ?? current.ruc,
      contactName: input.contactName === undefined ? current.contactName : input.contactName || null,
      phone: input.phone === undefined ? current.phone : input.phone || null,
      email: input.email === undefined ? current.email : input.email || null,
      address: input.address === undefined ? current.address : input.address || null,
      active: input.active ?? current.active,
    })
    .where(eq(suppliers.id, id))
    .returning();

  return toSupplierDto(row);
}

/**
 * Deja al proveedor con exactamente estos productos. Los que tenían otro
 * proveedor pasan a este.
 */
export async function setSupplierProducts(supplierId: number, productIds: number[]) {
  const db = await getDb();
  const ids = [...new Set(productIds)];
  return db.transaction(async (tx) => {
    const [supplier] = await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, supplierId));
    if (!supplier) throw notFound("Proveedor no encontrado");
    if (ids.length > 0) {
      const found = await tx.select({ id: products.id }).from(products).where(inArray(products.id, ids));
      if (found.length !== ids.length) throw notFound("Uno de los productos ya no existe");
    }

    await tx.delete(productSuppliers).where(eq(productSuppliers.supplierId, supplierId));
    if (ids.length > 0) {
      await tx.delete(productSuppliers).where(inArray(productSuppliers.productId, ids));
      await tx.insert(productSuppliers).values(ids.map((productId) => ({ productId, supplierId })));
    }
    return { count: ids.length };
  });
}
