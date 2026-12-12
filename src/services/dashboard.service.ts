import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { cashMovements, onlineOrders, products, saleItems, sales } from "@/db/schema";
import { dayBounds, isoDay, startOfDay } from "@/core/dates";
import { round2, toNumber } from "@/core/money";
import { cashSummary } from "./cash.service";
import { latestMovements } from "./kardex.service";
import { listSales } from "./sales.service";
import { toProductDto } from "./products.service";

export type DashboardDto = {
  today: {
    date: string;
    salesCount: number;
    salesTotal: number;
    unitsSold: number;
    ticketAverage: number;
    cashIncome: number;
    cashExpense: number;
    cashNet: number;
    profit: number;
    onlineCount: number;
  };
  ordersToPrepare: number;
  series: { date: string; label: string; total: number; count: number }[];
  lowStock: { id: number; sku: string; name: string; stock: number; minStock: number }[];
  topProducts: { productId: number; name: string; sku: string; units: number; total: number }[];
  recentSales: { id: number; number: string | null; customerName: string; total: number; createdAt: string; method: string; status: string }[];
  latestKardex: { id: number; productName: string; sku: string; kind: string; quantity: number; balance: number; reason: string; createdAt: string }[];
  inventory: { products: number; units: number; value: number; lowStockCount: number };
};

export async function getDashboard(): Promise<DashboardDto> {
  const db = await getDb();
  const today = dayBounds();
  const now = new Date();
  const seriesStart = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000));
  const monthStart = new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000);

  const [todaySales] = await db
    .select({
      count: sql<number>`count(distinct ${sales.id})::int`,
      total: sql<string>`coalesce(sum(distinct ${sales.total}), 0)`,
    })
    .from(sales)
    .where(
      and(
        eq(sales.status, "completada"),
        gte(sales.createdAt, today.start),
        lte(sales.createdAt, today.end),
      ),
    );

  const [todayUnits] = await db
    .select({
      units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::int`,
      total: sql<string>`coalesce(sum(${saleItems.lineSubtotal}), 0)`,
      cost: sql<string>`coalesce(sum(${saleItems.quantity} * ${saleItems.unitCost}), 0)`,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .where(
      and(
        eq(sales.status, "completada"),
        gte(sales.createdAt, today.start),
        lte(sales.createdAt, today.end),
      ),
    );

  const cash = await cashSummary({
    from: today.start.toISOString().slice(0, 10),
    to: today.end.toISOString().slice(0, 10),
  });

  const seriesRows = await db
    .select({ createdAt: sales.createdAt, total: sales.total })
    .from(sales)
    .where(and(eq(sales.status, "completada"), gte(sales.createdAt, seriesStart)))
    .orderBy(sales.createdAt);

  const buckets = new Map<string, { total: number; count: number }>();
  for (let index = 0; index < 7; index += 1) {
    const day = new Date(seriesStart.getTime() + index * 24 * 60 * 60 * 1000);
    buckets.set(isoDay(day), { total: 0, count: 0 });
  }
  for (const row of seriesRows) {
    const key = isoDay(row.createdAt);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.total = round2(bucket.total + toNumber(row.total));
      bucket.count += 1;
    }
  }

  const lowStockRows = await db
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      stock: products.stock,
      minStock: products.minStock,
    })
    .from(products)
    .where(and(eq(products.active, true), sql`${products.stock} <= ${products.minStock}`))
    .orderBy(products.stock)
    .limit(8);

  const topRows = await db
    .select({
      productId: products.id,
      name: products.name,
      sku: products.sku,
      units: sql<number>`coalesce(sum(${saleItems.quantity}), 0)::int`,
      total: sql<string>`coalesce(sum(${saleItems.lineSubtotal}), 0)`,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .innerJoin(products, eq(products.id, saleItems.productId))
    .where(and(eq(sales.status, "completada"), gte(sales.createdAt, monthStart)))
    .groupBy(products.id, products.name, products.sku)
    .orderBy(desc(sql`sum(${saleItems.quantity})`))
    .limit(5);

  const recent = await listSales({ limit: 6 });
  const kardex = await latestMovements(6);

  const [inventory] = await db
    .select({
      productCount: sql<number>`count(*)::int`,
      units: sql<number>`coalesce(sum(${products.stock}), 0)::int`,
      value: sql<string>`coalesce(sum(${products.stock} * ${products.cost}), 0)`,
      lowStockCount: sql<number>`coalesce(sum(case when ${products.stock} <= ${products.minStock} then 1 else 0 end), 0)::int`,
    })
    .from(products)
    .where(eq(products.active, true));

  const [cashTodaySummary] = await db
    .select({
      income: sql<string>`coalesce(sum(case when ${cashMovements.kind} = 'ingreso' then ${cashMovements.amount} else 0 end), 0)`,
      expense: sql<string>`coalesce(sum(case when ${cashMovements.kind} = 'egreso' then ${cashMovements.amount} else 0 end), 0)`,
    })
    .from(cashMovements)
    .where(and(gte(cashMovements.createdAt, today.start), lte(cashMovements.createdAt, today.end)));

  const [online] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(onlineOrders)
    .innerJoin(sales, eq(sales.id, onlineOrders.saleId))
    .where(and(eq(sales.status, "completada"), gte(sales.createdAt, today.start), lte(sales.createdAt, today.end)));

  const [toPrepare] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(onlineOrders)
    .where(eq(onlineOrders.status, "confirmado"));

  const salesTotal = round2(toNumber(todaySales?.total));
  const salesCount = todaySales?.count ?? 0;

  return {
    today: {
      date: isoDay(now),
      salesCount,
      salesTotal,
      unitsSold: todayUnits?.units ?? 0,
      ticketAverage: salesCount > 0 ? round2(salesTotal / salesCount) : 0,
      cashIncome: round2(toNumber(cashTodaySummary?.income)),
      cashExpense: round2(toNumber(cashTodaySummary?.expense)),
      cashNet: round2(toNumber(cashTodaySummary?.income) - toNumber(cashTodaySummary?.expense)),
      profit: round2(toNumber(todayUnits?.total) - toNumber(todayUnits?.cost)),
      onlineCount: online?.total ?? 0,
    },
    ordersToPrepare: toPrepare?.total ?? 0,
    series: [...buckets.entries()].map(([date, value]) => ({
      date,
      label: date.slice(8, 10) + "/" + date.slice(5, 7),
      total: value.total,
      count: value.count,
    })),
    lowStock: lowStockRows,
    topProducts: topRows.map((row) => ({ ...row, total: round2(toNumber(row.total)) })),
    recentSales: recent.map((sale) => ({
      id: sale.id,
      number: sale.number,
      customerName: sale.customerName,
      total: sale.total,
      createdAt: sale.createdAt,
      method: sale.method,
      status: sale.status,
    })),
    latestKardex: kardex.map((movement) => ({
      id: movement.id,
      productName: movement.productName,
      sku: movement.sku,
      kind: movement.kind,
      quantity: movement.quantity,
      balance: movement.balance,
      reason: movement.reason,
      createdAt: movement.createdAt,
    })),
    inventory: {
      products: inventory?.productCount ?? 0,
      units: inventory?.units ?? 0,
      value: round2(toNumber(inventory?.value)),
      lowStockCount: inventory?.lowStockCount ?? 0,
    },
  };
}

export { toProductDto };
