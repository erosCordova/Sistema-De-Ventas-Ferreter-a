import { sql } from "drizzle-orm";
import { getDb } from "./client";
import { users } from "./schema";
import { createUser } from "@/services/auth.service";
import { createSupplier } from "@/services/suppliers.service";
import { createProduct, adjustStock } from "@/services/products.service";
import { createPurchase } from "@/services/purchases.service";
import { createSale } from "@/services/sales.service";
import { createReturn } from "@/services/returns.service";
import type { SessionUser } from "@/core/auth";

const ADMIN: SessionUser = { id: 0, name: "Administrador", email: "admin@kardex.pe", role: "admin" };

type SeedProduct = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  cost: number;
  minStock: number;
};

const CATALOG: SeedProduct[] = [
  { sku: "HER-001", name: "Taladro percutor 750W", category: "Herramientas eléctricas", unit: "UND", price: 289, cost: 198.5, minStock: 3 },
  { sku: "HER-002", name: 'Amoladora angular 4 1/2"', category: "Herramientas eléctricas", unit: "UND", price: 219, cost: 149, minStock: 3 },
  { sku: "HER-003", name: "Juego de llaves mixtas 12 piezas", category: "Herramientas manuales", unit: "JGO", price: 89.9, cost: 58, minStock: 5 },
  { sku: "HER-004", name: "Martillo de bola 16 oz", category: "Herramientas manuales", unit: "UND", price: 32.5, cost: 20.4, minStock: 8 },
  { sku: "HER-005", name: "Cinta métrica 5 m", category: "Herramientas manuales", unit: "UND", price: 18.9, cost: 11.2, minStock: 10 },
  { sku: "ELE-001", name: "Cable THW 2.5 mm² rollo 100 m", category: "Eléctrico", unit: "RLL", price: 189, cost: 128, minStock: 4 },
  { sku: "ELE-002", name: "Tomacorriente doble 16A", category: "Eléctrico", unit: "UND", price: 12.5, cost: 7.4, minStock: 20 },
  { sku: "ELE-003", name: "Interruptor termomagnético 2x20A", category: "Eléctrico", unit: "UND", price: 38, cost: 24.5, minStock: 10 },
  { sku: "ELE-004", name: "Foco LED 9W E27", category: "Eléctrico", unit: "UND", price: 9.9, cost: 5.6, minStock: 25 },
  { sku: "CON-001", name: "Cemento Portland 42.5 kg", category: "Construcción", unit: "BOL", price: 34.9, cost: 26.1, minStock: 15 },
  { sku: "CON-002", name: 'Fierro corrugado 3/8" x 9 m', category: "Construcción", unit: "VAR", price: 42.75, cost: 31.2, minStock: 10 },
  { sku: "PIN-001", name: "Pintura látex blanca 1 galón", category: "Pintura", unit: "GAL", price: 54.9, cost: 37.5, minStock: 6 },
  { sku: "PIN-002", name: 'Brocha 4" cerda natural', category: "Pintura", unit: "UND", price: 11.5, cost: 6.8, minStock: 12 },
  { sku: "SEG-001", name: "Guantes de seguridad nitrilo", category: "Seguridad", unit: "PAR", price: 8.5, cost: 4.6, minStock: 30 },
  { sku: "SEG-002", name: "Casco de seguridad blanco", category: "Seguridad", unit: "UND", price: 22, cost: 13.4, minStock: 10 },
  { sku: "FIJ-001", name: 'Caja de tornillos 8x1" (100 u)', category: "Fijaciones", unit: "CJ", price: 15.9, cost: 9.4, minStock: 12 },
];

const SUPPLIERS = [
  { name: "Distribuidora Ferretera Andina SAC", ruc: "20512345678", contactName: "Luis Ramírez", phone: "987654321", email: "ventas@andina.pe", address: "Av. Argentina 1450, Lima" },
  { name: "Importaciones Eléctricas Lima EIRL", ruc: "20601234567", contactName: "Rosa Quispe", phone: "998112233", email: "contacto@ielima.pe", address: "Jr. Paruro 820, Lima" },
  { name: "Cementos y Aceros del Sur SA", ruc: "20487654321", contactName: "Jorge Salas", phone: "955667788", email: "logistica@casur.pe", address: "Carretera Central km 12, Ate" },
  { name: "Pinturas Perú SAC", ruc: "20345678901", contactName: "Mariela Torres", phone: "944556677", email: "m.torres@pinturasperu.pe", address: "Av. Grau 233, Callao" },
];

async function tableCount(table: "users"): Promise<number> {
  const db = await getDb();
  const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  return row?.count ?? 0;
}

/**
 * Datos de demostración: usuarios por rol, catálogo de ferretería,
 * proveedores y operaciones reales (compras, ventas, devolución y ajuste)
 * para que el panel tenga información desde el primer arranque.
 */
export async function seedDemoData(): Promise<boolean> {
  if ((await tableCount("users")) > 0) return false;

  const admin = await createUser({
    name: "Administrador",
    email: "admin@kardex.pe",
    password: "admin123",
    role: "admin",
    active: true,
  });
  const seller = await createUser({
    name: "Vendedor Mostrador",
    email: "ventas@kardex.pe",
    password: "ventas123",
    role: "vendedor",
    active: true,
  });
  const warehouse = await createUser({
    name: "Almacenero Central",
    email: "almacen@kardex.pe",
    password: "almacen123",
    role: "almacenero",
    active: true,
  });

  const adminSession: SessionUser = { id: admin.id, name: admin.name, email: admin.email, role: "admin" };
  const sellerSession: SessionUser = { id: seller.id, name: seller.name, email: seller.email, role: "vendedor" };
  const warehouseSession: SessionUser = {
    id: warehouse.id,
    name: warehouse.name,
    email: warehouse.email,
    role: "almacenero",
  };

  const supplierRows = [];
  for (const supplier of SUPPLIERS) {
    supplierRows.push(await createSupplier({ ...supplier, active: true }));
  }

  const products = new Map<string, number>();
  for (const item of CATALOG) {
    const created = await createProduct({
      sku: item.sku,
      name: item.name,
      category: item.category,
      unit: item.unit,
      price: item.price,
      minStock: item.minStock,
      active: true,
    });
    products.set(item.sku, created.id);
  }

  const id = (sku: string): number => {
    const value = products.get(sku);
    if (!value) throw new Error(`SKU de semilla inexistente: ${sku}`);
    return value;
  };

  // Compras iniciales (reubicadas en el tiempo): dan stock y costo promedio.
  const purchaseSeeds: { daysAgo: number; id: number }[] = [];

  const purchases = [
    {
      daysAgo: 25,
      supplierId: supplierRows[0].id,
      documentType: "Factura" as const,
      documentNumber: "F001-24871",
      method: "transferencia" as const,
      items: [
        { productId: id("HER-001"), quantity: 6, unitCost: 198.5 },
        { productId: id("HER-002"), quantity: 5, unitCost: 149 },
        { productId: id("HER-003"), quantity: 10, unitCost: 58 },
        { productId: id("HER-004"), quantity: 18, unitCost: 20.4 },
        { productId: id("HER-005"), quantity: 24, unitCost: 11.2 },
        { productId: id("FIJ-001"), quantity: 30, unitCost: 9.4 },
      ],
    },
    {
      daysAgo: 22,
      supplierId: supplierRows[1].id,
      documentType: "Factura" as const,
      documentNumber: "F002-11908",
      method: "efectivo" as const,
      items: [
        { productId: id("ELE-001"), quantity: 10, unitCost: 128 },
        { productId: id("ELE-002"), quantity: 60, unitCost: 7.4 },
        { productId: id("ELE-003"), quantity: 24, unitCost: 24.5 },
        { productId: id("ELE-004"), quantity: 80, unitCost: 5.6 },
        { productId: id("SEG-001"), quantity: 40, unitCost: 4.6 },
        { productId: id("SEG-002"), quantity: 20, unitCost: 13.4 },
      ],
    },
    {
      daysAgo: 18,
      supplierId: supplierRows[2].id,
      documentType: "Factura" as const,
      documentNumber: "F003-77214",
      method: "transferencia" as const,
      items: [
        { productId: id("CON-001"), quantity: 40, unitCost: 26.1 },
        { productId: id("CON-002"), quantity: 30, unitCost: 31.2 },
      ],
    },
    {
      daysAgo: 12,
      supplierId: supplierRows[3].id,
      documentType: "Boleta" as const,
      documentNumber: "B001-3391",
      method: "yape" as const,
      items: [
        { productId: id("PIN-001"), quantity: 16, unitCost: 37.5 },
        { productId: id("PIN-002"), quantity: 30, unitCost: 6.8 },
      ],
    },
  ];

  for (const purchase of purchases) {
    const created = await createPurchase(
      {
        supplierId: purchase.supplierId,
        documentType: purchase.documentType,
        documentNumber: purchase.documentNumber,
        method: purchase.method,
        items: purchase.items,
      },
      warehouseSession,
    );
    purchaseSeeds.push({ daysAgo: purchase.daysAgo, id: created.id });
  }

  // Ventas de los últimos días (se reubican en el tiempo al final).
  const saleSpecs: { daysAgo: number; customerName: string; customerDoc?: string; method: "efectivo" | "tarjeta" | "yape" | "transferencia"; items: { sku: string; quantity: number }[] }[] = [
    { daysAgo: 5, customerName: "Constructora Los Andes SAC", customerDoc: "20554433221", method: "transferencia", items: [{ sku: "CON-001", quantity: 12 }, { sku: "CON-002", quantity: 8 }] },
    { daysAgo: 4, customerName: "María Fernanda Rojas", customerDoc: "45873321", method: "efectivo", items: [{ sku: "PIN-001", quantity: 3 }, { sku: "PIN-002", quantity: 4 }] },
    { daysAgo: 3, customerName: "Electricidad San Martín EIRL", customerDoc: "20601122334", method: "yape", items: [{ sku: "ELE-001", quantity: 4 }, { sku: "ELE-002", quantity: 20 }, { sku: "ELE-004", quantity: 30 }] },
    { daysAgo: 2, customerName: "Taller Mecánico Ramírez", customerDoc: "10456789012", method: "tarjeta", items: [{ sku: "HER-001", quantity: 2 }, { sku: "HER-003", quantity: 3 }] },
    { daysAgo: 1, customerName: "Cliente varios", method: "efectivo", items: [{ sku: "SEG-001", quantity: 6 }, { sku: "SEG-002", quantity: 3 }, { sku: "HER-005", quantity: 4 }] },
    { daysAgo: 0, customerName: "Obras Civiles Chosica SAC", customerDoc: "20445566778", method: "transferencia", items: [{ sku: "HER-002", quantity: 2 }, { sku: "ELE-003", quantity: 4 }, { sku: "FIJ-001", quantity: 6 }] },
  ];

  const createdSales = [];
  for (const spec of saleSpecs) {
    const sale = await createSale(
      {
        customerName: spec.customerName,
        customerDoc: spec.customerDoc,
        method: spec.method,
        items: spec.items.map((item) => ({ productId: id(item.sku), quantity: item.quantity })),
      },
      sellerSession,
    );
    createdSales.push({ sale, daysAgo: spec.daysAgo });
  }

  // Reubica las operaciones de ejemplo en los últimos días para el gráfico del panel.
  const db = await getDb();
  for (const entry of createdSales) {
    if (entry.daysAgo === 0) continue;
    const interval = sql.raw(`interval '${entry.daysAgo} days'`);
    await db.execute(sql`update sales set created_at = now() - ${interval} where id = ${entry.sale.id}`);
    await db.execute(sql`update cash_movements set created_at = now() - ${interval} where source = 'venta' and reference_id = ${entry.sale.id}`);
    await db.execute(sql`update kardex_movements set created_at = now() - ${interval} where reference_type = 'venta' and reference_id = ${entry.sale.id}`);
  }

  for (const entry of purchaseSeeds) {
    const interval = sql.raw(`interval '${entry.daysAgo} days'`);
    await db.execute(sql`update purchases set created_at = now() - ${interval} where id = ${entry.id}`);
    await db.execute(sql`update cash_movements set created_at = now() - ${interval} where source = 'compra' and reference_id = ${entry.id}`);
    await db.execute(sql`update kardex_movements set created_at = now() - ${interval} where reference_type = 'compra' and reference_id = ${entry.id}`);
  }

  // Devolución parcial de una venta: egresa caja y reingresa stock con traza.
  const firstSale = createdSales[0].sale;
  await createReturn(
    {
      type: "venta",
      referenceId: firstSale.id,
      reason: "Bolsa de cemento llegó endurecida",
      method: "efectivo",
      items: [{ productId: id("CON-001"), quantity: 2 }],
    },
    adminSession,
  );

  // Ajuste de inventario por producto dañado.
  await adjustStock(id("PIN-002"), -1, "Brocha dañada en almacén", adminSession);

  return true;
}
