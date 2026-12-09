import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { cashMovements, users } from "@/db/schema";
import type { SessionUser } from "@/core/auth";
import { round2, toNumber } from "@/core/money";
import { dayBounds, rangeBounds } from "@/core/dates";
import type { CashMovementInput } from "@/schemas/cash";

export type CashMethod = "efectivo" | "tarjeta" | "yape" | "transferencia";

export type CashMovementDto = {
  id: number;
  kind: "ingreso" | "egreso";
  method: CashMethod;
  amount: number;
  concept: string;
  source: "venta" | "compra" | "devolucion" | "manual";
  referenceId: number | null;
  userName: string;
  createdAt: string;
};

export type CashFilters = {
  from?: string;
  to?: string;
  method?: CashMethod;
  kind?: "ingreso" | "egreso";
  limit?: number;
};

export type CashSummary = {
  range: { from: string; to: string };
  totalIncome: number;
  totalExpense: number;
  net: number;
  byMethod: { method: CashMethod; income: number; expense: number; net: number }[];
  count: number;
};

export async function listCashMovements(filters: CashFilters = {}): Promise<CashMovementDto[]> {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const conditions = [gte(cashMovements.createdAt, start), lte(cashMovements.createdAt, end)];

  if (filters.method) conditions.push(eq(cashMovements.method, filters.method));
  if (filters.kind) conditions.push(eq(cashMovements.kind, filters.kind));

  const rows = await db
    .select({
      id: cashMovements.id,
      kind: cashMovements.kind,
      method: cashMovements.method,
      amount: cashMovements.amount,
      concept: cashMovements.concept,
      source: cashMovements.source,
      referenceId: cashMovements.referenceId,
      createdAt: cashMovements.createdAt,
      userName: users.name,
    })
    .from(cashMovements)
    .innerJoin(users, eq(users.id, cashMovements.userId))
    .where(and(...conditions))
    .orderBy(desc(cashMovements.id))
    .limit(filters.limit ?? 200);

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    method: row.method,
    amount: toNumber(row.amount),
    concept: row.concept,
    source: row.source,
    referenceId: row.referenceId,
    userName: row.userName,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function cashSummary(filters: CashFilters = {}): Promise<CashSummary> {
  const db = await getDb();
  const { start, end } = rangeBounds(filters.from, filters.to);
  const conditions = [gte(cashMovements.createdAt, start), lte(cashMovements.createdAt, end)];
  if (filters.method) conditions.push(eq(cashMovements.method, filters.method));

  const rows = await db
    .select({
      method: cashMovements.method,
      kind: cashMovements.kind,
      amount: sql<string>`coalesce(sum(${cashMovements.amount}), 0)`,
      count: sql<number>`count(*)::int`,
    })
    .from(cashMovements)
    .where(and(...conditions))
    .groupBy(cashMovements.method, cashMovements.kind);

  const methods: CashMethod[] = ["efectivo", "tarjeta", "yape", "transferencia"];
  const byMethod = methods.map((method) => {
    const income = round2(
      toNumber(rows.find((row) => row.method === method && row.kind === "ingreso")?.amount),
    );
    const expense = round2(
      toNumber(rows.find((row) => row.method === method && row.kind === "egreso")?.amount),
    );
    return { method, income, expense, net: round2(income - expense) };
  });

  const totalIncome = round2(byMethod.reduce((acc, item) => acc + item.income, 0));
  const totalExpense = round2(byMethod.reduce((acc, item) => acc + item.expense, 0));
  const count = rows.reduce((acc, row) => acc + row.count, 0);

  return {
    range: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
    totalIncome,
    totalExpense,
    net: round2(totalIncome - totalExpense),
    byMethod,
    count,
  };
}

export async function todaySummary() {
  const { start, end } = dayBounds();
  const summary = await cashSummary({
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  });
  return summary;
}

export async function createCashMovement(
  input: CashMovementInput,
  user: SessionUser,
): Promise<CashMovementDto> {
  const db = await getDb();
  const [row] = await db
    .insert(cashMovements)
    .values({
      kind: input.kind,
      method: input.method,
      amount: String(round2(input.amount)),
      concept: input.concept,
      source: "manual",
      referenceId: null,
      userId: user.id,
    })
    .returning();

  return {
    id: row.id,
    kind: row.kind,
    method: row.method,
    amount: toNumber(row.amount),
    concept: row.concept,
    source: row.source,
    referenceId: row.referenceId,
    userName: user.name,
    createdAt: row.createdAt.toISOString(),
  };
}
