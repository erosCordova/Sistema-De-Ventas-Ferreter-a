import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/db/schema";
import { setDb, type Database } from "@/db/client";
import { DDL_STATEMENTS } from "@/db/generated/ddl";
import type { SessionUser } from "@/core/auth";
import { login, createUser } from "@/services/auth.service";
import { createSupplier } from "@/services/suppliers.service";
import { createProduct, adjustStock, listProducts } from "@/services/products.service";
import { createPurchase } from "@/services/purchases.service";
import { createSale } from "@/services/sales.service";
import { createReturn } from "@/services/returns.service";
import { cashSummary, listCashMovements } from "@/services/cash.service";
import { getKardex } from "@/services/kardex.service";
import { getDashboard } from "@/services/dashboard.service";

/**
 * Pruebas de integración sobre Postgres real (PGlite) ejecutando la misma
 * capa de servicios que usa la API. Cubren las reglas críticas: stock,
 * costo promedio, IGV, caja, Kardex y devoluciones.
 */

let admin: SessionUser;
let productId: number;
let supplierId: number;
let saleId: number;
let purchaseId: number;

beforeAll(async () => {
  const client = new PGlite();
  const db = drizzle(client, { schema }) as unknown as Database;
  setDb(db);

  for (const statement of DDL_STATEMENTS) {
    await db.execute(sql.raw(statement));
  }
});

describe("autenticación", () => {
  it("crea un usuario y firma un token válido", async () => {
    const user = await createUser({
      name: "Admin Pruebas",
      email: "admin@test.pe",
      password: "secreto123",
      role: "admin",
      active: true,
    });
    admin = { id: user.id, name: user.name, email: user.email, role: "admin" };

    const session = await login({ email: "admin@test.pe", password: "secreto123" });
    expect(session.token.split(".")).toHaveLength(3);
    expect(session.user.role).toBe("admin");
  });

  it("rechaza credenciales incorrectas", async () => {
    await expect(login({ email: "admin@test.pe", password: "otra" })).rejects.toThrow(
      /incorrectos/i,
    );
  });
});

describe("inventario y compras", () => {
  it("crea un producto y registra un ajuste con traza", async () => {
    const product = await createProduct({
      sku: "TAL-001",
      name: "Taladro de prueba",
      category: "Herramientas",
      unit: "UND",
      price: 100,
      minStock: 2,
      active: true,
    });
    productId = product.id;

    const adjusted = await adjustStock(productId, 10, "Ingreso inicial de prueba", admin);
    expect(adjusted.stock).toBe(10);
    expect(adjusted.cost).toBe(0);
  });

  it("registra una compra y recalcula el costo promedio ponderado", async () => {
    const supplier = await createSupplier({
      name: "Proveedor de prueba SAC",
      ruc: "20123456789",
      active: true,
    });
    supplierId = supplier.id;

    const purchase = await createPurchase(
      {
        supplierId,
        documentType: "Factura",
        documentNumber: "F001-000001",
        method: "transferencia",
        items: [{ productId, quantity: 10, unitCost: 50 }],
      },
      admin,
    );

    purchaseId = purchase.id;
    expect(purchase.number).toBe("F001-000001");
    expect(purchase.subtotal).toBe(500);
    expect(purchase.igv).toBe(90);
    expect(purchase.total).toBe(590);

    const [product] = (await listProducts({})).data.filter((item) => item.id === productId);
    expect(product.stock).toBe(20);
    expect(product.cost).toBe(25);

    const kardex = await getKardex(productId);
    expect(kardex.totals.finalBalance).toBe(20);
    expect(kardex.movements[0].kind).toBe("entrada"); // ajuste inicial de +10
    expect(kardex.movements.length).toBe(2);

    const emptyFutureRange = await getKardex(productId, {
      from: "2099-01-01",
      to: "2099-01-31",
    });
    expect(emptyFutureRange.movements).toHaveLength(0);
    expect(emptyFutureRange.totals.initialBalance).toBe(20);
    expect(emptyFutureRange.totals.finalBalance).toBe(20);
    expect(emptyFutureRange.totals.stockValue).toBe(500);

    const beforeFirstMovement = await getKardex(productId, {
      from: "2000-01-01",
      to: "2000-01-31",
    });
    expect(beforeFirstMovement.movements).toHaveLength(0);
    expect(beforeFirstMovement.totals.initialBalance).toBe(0);
    expect(beforeFirstMovement.totals.finalBalance).toBe(0);
    expect(beforeFirstMovement.totals.stockValue).toBe(0);
  });
});

describe("ventas", () => {
  it("emite la boleta con IGV, descuenta stock y registra caja", async () => {
    const sale = await createSale(
      {
        customerName: "Cliente de prueba",
        customerDoc: "45678912",
        method: "efectivo",
        items: [{ productId, quantity: 2 }],
      },
      admin,
    );
    saleId = sale.id;

    expect(sale.number).toMatch(/^B001-\d{6}$/);
    expect(sale.subtotal).toBe(200);
    expect(sale.igv).toBe(36);
    expect(sale.total).toBe(236);
    expect(sale.status).toBe("completada");

    const [product] = (await listProducts({})).data.filter((item) => item.id === productId);
    expect(product.stock).toBe(18);

    const { movements: ledger, totals: ledgerTotals } = await getKardex(productId);
    expect(ledger.at(-1)).toMatchObject({ kind: "salida", quantity: -2 });
    expect(ledgerTotals.exits).toBe(2);

    const movements = await listCashMovements({});
    const income = movements.find((movement) => movement.source === "venta");
    expect(income?.amount).toBe(236);
    expect(income?.kind).toBe("ingreso");
  });

  it("bloquea la venta cuando no hay stock suficiente", async () => {
    await expect(
      createSale(
        {
          customerName: "Cliente sin stock",
          method: "efectivo",
          items: [{ productId, quantity: 999 }],
        },
        admin,
      ),
    ).rejects.toThrow(/Stock insuficiente/i);
  });
});

describe("devoluciones y caja", () => {
  it("revierte la venta completa, reingresa stock y anula el comprobante", async () => {
    const result = await createReturn(
      {
        type: "venta",
        referenceId: saleId,
        reason: "Cliente devuelve el equipo",
        method: "efectivo",
        items: [{ productId, quantity: 1 }, { productId, quantity: 1 }],
      },
      admin,
    );

    expect(result.total).toBe(236);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].quantity).toBe(2);

    const [product] = (await listProducts({})).data.filter((item) => item.id === productId);
    expect(product.stock).toBe(20);

    const kardex = await getKardex(productId);
    expect(kardex.totals.finalBalance).toBe(20);

    const summary = await cashSummary({});
    expect(summary.totalIncome).toBe(236);
    expect(summary.totalExpense).toBe(826);
    expect(summary.net).toBe(-590);
  });

  it("impide devolver más unidades de las vendidas", async () => {
    await expect(
      createReturn(
        {
          type: "venta",
          referenceId: saleId,
          reason: "Segunda devolución indebida",
          method: "efectivo",
          items: [{ productId, quantity: 1 }],
        },
        admin,
      ),
    ).rejects.toThrow(/ya está anulada/i);
  });
});

describe("panel", () => {
  it("excluye los comprobantes anulados y refleja caja e inventario", async () => {
    const dashboard = await getDashboard();

    // La única venta fue devuelta por completo: queda anulada y no suma al día.
    expect(dashboard.today.salesCount).toBe(0);
    expect(dashboard.today.salesTotal).toBe(0);
    expect(dashboard.today.cashIncome).toBe(236); // cobro de la venta
    expect(dashboard.today.cashExpense).toBe(826); // compra 590 + devolución 236
    expect(dashboard.today.cashNet).toBe(-590);

    expect(dashboard.series).toHaveLength(7);
    expect(dashboard.inventory.value).toBe(500); // 20 unidades * costo 25
    expect(dashboard.inventory.products).toBe(1);
    expect(dashboard.inventory.lowStockCount).toBe(0);
  });
});

describe("devoluciones de compra", () => {
  it("valora una devolución al proveedor al costo promedio vigente", async () => {
    const result = await createReturn(
      {
        type: "compra",
        referenceId: purchaseId,
        reason: "Devolución parcial al proveedor",
        method: "transferencia",
        items: [{ productId, quantity: 1 }],
      },
      admin,
    );

    expect(result.total).toBe(59);
    const [product] = (await listProducts({})).data.filter((item) => item.id === productId);
    expect(product.stock).toBe(19);
    expect(product.cost).toBe(25);

    const kardex = await getKardex(productId);
    const lastMovement = kardex.movements[kardex.movements.length - 1];
    expect(lastMovement.kind).toBe("salida");
    expect(lastMovement.unitCost).toBe(25);
    expect(lastMovement.totalValue).toBe(475);
    expect(lastMovement.balance).toBe(19);
  });
});
