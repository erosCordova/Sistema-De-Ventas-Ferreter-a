import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { kardexMovements, products, users } from "@/db/schema";
import { notFound } from "@/core/errors";
import { round2, toNumber } from "@/core/money";
import { rangeBounds } from "@/core/dates";
import { toProductDto, type ProductDto } from "./products.service";

export type KardexMovementDto = {
  id: number;
  kind: "entrada" | "salida" | "ajuste";
  reason: string;
  quantity: number;
  balance: number;
  unitCost: number;
  totalValue: number;
  referenceType: string;
  referenceId: number | null;
  userName: string;
  createdAt: string;
};

export type KardexDto = {
  product: ProductDto;
  movements: KardexMovementDto[];
  totals: {
    entries: number;
    exits: number;
    initialBalance: number;
    finalBalance: number;
    stockValue: number;
  };
};

export async function getKardex(
  productId: number,
  filters: { from?: string; to?: string } = {},
): Promise<KardexDto> {
  const db = await getDb();
  const [product] = await db.select().from(products).where(eq(products.id, productId));
  if (!product) throw notFound("Producto no encontrado");

  const { start, end } = rangeBounds(filters.from, filters.to);
  const rows = await db
    .select({
      id: kardexMovements.id,
      kind: kardexMovements.kind,
      reason: kardexMovements.reason,
      quantity: kardexMovements.quantity,
      balance: kardexMovements.balance,
      unitCost: kardexMovements.unitCost,
      totalValue: kardexMovements.totalValue,
      referenceType: kardexMovements.referenceType,
      referenceId: kardexMovements.referenceId,
      createdAt: kardexMovements.createdAt,
      userName: users.name,
    })
    .from(kardexMovements)
    .innerJoin(users, eq(users.id, kardexMovements.userId))
    .where(
      and(
        eq(kardexMovements.productId, productId),
        gte(kardexMovements.createdAt, start),
        lte(kardexMovements.createdAt, end),
      ),
    )
    .orderBy(asc(kardexMovements.createdAt), asc(kardexMovements.id));

  const dto = toProductDto(product);
  const movements = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    reason: row.reason,
    quantity: row.quantity,
    balance: row.balance,
    unitCost: toNumber(row.unitCost),
    totalValue: toNumber(row.totalValue),
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    userName: row.userName,
    createdAt: row.createdAt.toISOString(),
  }));

  const entries = movements
    .filter((movement) => movement.quantity > 0)
    .reduce((acc, movement) => acc + movement.quantity, 0);
  const exits = movements
    .filter((movement) => movement.quantity < 0)
    .reduce((acc, movement) => acc + Math.abs(movement.quantity), 0);
  const initialBalance = movements.length > 0 ? movements[0].balance - movements[0].quantity : 0;

  return {
    product: dto,
    movements,
    totals: {
      entries,
      exits,
      initialBalance,
      finalBalance: movements.length > 0 ? movements[movements.length - 1].balance : dto.stock,
      stockValue: round2(dto.stock * dto.cost),
    },
  };
}

export async function latestMovements(limit = 20) {
  const db = await getDb();
  const rows = await db
    .select({
      id: kardexMovements.id,
      kind: kardexMovements.kind,
      reason: kardexMovements.reason,
      quantity: kardexMovements.quantity,
      balance: kardexMovements.balance,
      createdAt: kardexMovements.createdAt,
      productId: products.id,
      productName: products.name,
      sku: products.sku,
      unit: products.unit,
    })
    .from(kardexMovements)
    .innerJoin(products, eq(products.id, kardexMovements.productId))
    .orderBy(desc(kardexMovements.id))
    .limit(limit);

  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}
