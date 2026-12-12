import { and, asc, desc, eq, gt, lte } from "drizzle-orm";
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

  // Se leen todos los movimientos hasta el cierre para reconstruir el saldo
  // de apertura, incluso cuando el período consultado no contiene movimientos.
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
    .where(and(eq(kardexMovements.productId, productId), lte(kardexMovements.createdAt, end)))
    .orderBy(asc(kardexMovements.createdAt), asc(kardexMovements.id));

  const [futureMovement] = await db
    .select({ id: kardexMovements.id })
    .from(kardexMovements)
    .where(and(eq(kardexMovements.productId, productId), gt(kardexMovements.createdAt, end)))
    .orderBy(asc(kardexMovements.createdAt), asc(kardexMovements.id))
    .limit(1);

  const dto = toProductDto(product);
  const hasMovementHistory = rows.length > 0 || Boolean(futureMovement);
  const allMovements: KardexMovementDto[] = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    reason: row.reason,
    // Ventas y devoluciones a proveedor se guardan en positivo con kind "salida".
    quantity: row.kind === "salida" ? -Math.abs(row.quantity) : row.quantity,
    balance: row.balance,
    unitCost: toNumber(row.unitCost),
    totalValue: toNumber(row.totalValue),
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    userName: row.userName,
    createdAt: row.createdAt.toISOString(),
  }));

  const periodMovements = allMovements.filter((movement) => {
    const timestamp = new Date(movement.createdAt).getTime();
    return timestamp >= start.getTime() && timestamp <= end.getTime();
  });
  const beforePeriod = allMovements.filter(
    (movement) => new Date(movement.createdAt).getTime() < start.getTime(),
  );
  const latestAtClose = allMovements.at(-1);

  const entries = periodMovements
    .filter((movement) => movement.quantity > 0)
    .reduce((acc, movement) => acc + movement.quantity, 0);
  const exits = periodMovements
    .filter((movement) => movement.quantity < 0)
    .reduce((acc, movement) => acc + Math.abs(movement.quantity), 0);

  // Si hay historial, el primer movimiento parte del saldo cero; si no hay
  // historial (datos antiguos), se conserva el stock del catálogo como base.
  const initialBalance = beforePeriod.length > 0
    ? beforePeriod[beforePeriod.length - 1].balance
    : hasMovementHistory
      ? 0
      : dto.stock;
  const finalBalance = latestAtClose?.balance ?? (hasMovementHistory ? 0 : dto.stock);
  const costAtClose = latestAtClose?.unitCost ?? (hasMovementHistory ? 0 : dto.cost);

  return {
    product: dto,
    movements: periodMovements,
    totals: {
      entries,
      exits,
      initialBalance,
      finalBalance,
      stockValue: round2(finalBalance * costAtClose),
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
