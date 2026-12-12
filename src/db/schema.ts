import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { DeliveryType, OrderPayment, OrderStatus } from "../core/store";

/* ------------------------------------------------------------------ */
/* Enumeraciones                                                       */
/* ------------------------------------------------------------------ */

export const userRoleEnum = pgEnum("user_role", ["admin", "vendedor", "almacenero"]);
export const saleStatusEnum = pgEnum("sale_status", ["completada", "anulada"]);
export const purchaseStatusEnum = pgEnum("purchase_status", ["registrada", "anulada"]);
export const returnTypeEnum = pgEnum("return_type", ["venta", "compra"]);
export const cashKindEnum = pgEnum("cash_kind", ["ingreso", "egreso"]);
export const cashMethodEnum = pgEnum("cash_method", [
  "efectivo",
  "tarjeta",
  "yape",
  "transferencia",
]);
export const cashSourceEnum = pgEnum("cash_source", ["venta", "compra", "devolucion", "manual"]);
export const kardexKindEnum = pgEnum("kardex_kind", ["entrada", "salida", "ajuste"]);
export const kardexRefEnum = pgEnum("kardex_ref", [
  "venta",
  "compra",
  "devolucion",
  "ajuste",
  "inventario",
]);

/* ------------------------------------------------------------------ */
/* Usuarios                                                            */
/* ------------------------------------------------------------------ */

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("vendedor"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

/* ------------------------------------------------------------------ */
/* Proveedores                                                         */
/* ------------------------------------------------------------------ */

export const suppliers = pgTable(
  "suppliers",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    ruc: text("ruc").notNull(),
    contactName: text("contact_name"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("suppliers_ruc_unique").on(table.ruc)],
);

/* ------------------------------------------------------------------ */
/* Productos (catálogo + stock + costo promedio)                       */
/* ------------------------------------------------------------------ */

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull().default("General"),
    unit: text("unit").notNull().default("UND"),
    price: numeric("price", { precision: 14, scale: 2 }).notNull().default("0"),
    cost: numeric("cost", { precision: 14, scale: 4 }).notNull().default("0"),
    stock: integer("stock").notNull().default(0),
    minStock: integer("min_stock").notNull().default(0),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("products_sku_unique").on(table.sku),
    index("products_name_idx").on(table.name),
  ],
);

/* ------------------------------------------------------------------ */
/* Ventas                                                              */
/* ------------------------------------------------------------------ */

export const sales = pgTable(
  "sales",
  {
    id: serial("id").primaryKey(),
    number: text("number"),
    customerName: text("customer_name").notNull().default("Cliente varios"),
    customerDoc: text("customer_doc"),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).notNull().default("0"),
    igv: numeric("igv", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    method: cashMethodEnum("method").notNull().default("efectivo"),
    status: saleStatusEnum("status").notNull().default("completada"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_number_unique").on(table.number),
    index("sales_created_idx").on(table.createdAt),
  ],
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: serial("id").primaryKey(),
    saleId: integer("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull(),
    lineSubtotal: numeric("line_subtotal", { precision: 14, scale: 2 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 4 }).notNull(),
  },
  (table) => [index("sale_items_sale_idx").on(table.saleId)],
);

/* ------------------------------------------------------------------ */
/* Compras                                                             */
/* ------------------------------------------------------------------ */

export const purchases = pgTable(
  "purchases",
  {
    id: serial("id").primaryKey(),
    number: text("number"),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    documentType: text("document_type").notNull().default("Factura"),
    documentNumber: text("document_number"),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).notNull().default("0"),
    igv: numeric("igv", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    method: cashMethodEnum("method").notNull().default("efectivo"),
    status: purchaseStatusEnum("status").notNull().default("registrada"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("purchases_number_unique").on(table.number),
    index("purchases_created_idx").on(table.createdAt),
  ],
);

export const purchaseItems = pgTable(
  "purchase_items",
  {
    id: serial("id").primaryKey(),
    purchaseId: integer("purchase_id")
      .notNull()
      .references(() => purchases.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 4 }).notNull(),
    lineSubtotal: numeric("line_subtotal", { precision: 14, scale: 2 }).notNull(),
  },
  (table) => [index("purchase_items_purchase_idx").on(table.purchaseId)],
);

/* ------------------------------------------------------------------ */
/* Devoluciones                                                        */
/* ------------------------------------------------------------------ */

export const returns = pgTable(
  "returns",
  {
    id: serial("id").primaryKey(),
    number: text("number"),
    type: returnTypeEnum("type").notNull(),
    referenceId: integer("reference_id").notNull(),
    referenceNumber: text("reference_number"),
    reason: text("reason").notNull(),
    total: numeric("total", { precision: 14, scale: 2 }).notNull().default("0"),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("returns_type_reference_idx").on(table.type, table.referenceId)],
);

export const returnItems = pgTable(
  "return_items",
  {
    id: serial("id").primaryKey(),
    returnId: integer("return_id")
      .notNull()
      .references(() => returns.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 14, scale: 2 }).notNull(),
    lineSubtotal: numeric("line_subtotal", { precision: 14, scale: 2 }).notNull(),
  },
  (table) => [index("return_items_return_idx").on(table.returnId)],
);

/* ------------------------------------------------------------------ */
/* Caja                                                                */
/* ------------------------------------------------------------------ */

export const cashMovements = pgTable(
  "cash_movements",
  {
    id: serial("id").primaryKey(),
    kind: cashKindEnum("kind").notNull(),
    method: cashMethodEnum("method").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    concept: text("concept").notNull(),
    source: cashSourceEnum("source").notNull().default("manual"),
    referenceId: integer("reference_id"),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("cash_created_idx").on(table.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Kardex (movimientos de almacén)                                     */
/* ------------------------------------------------------------------ */

export const kardexMovements = pgTable(
  "kardex_movements",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    kind: kardexKindEnum("kind").notNull(),
    reason: text("reason").notNull(),
    quantity: integer("quantity").notNull(),
    balance: integer("balance").notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 4 }).notNull(),
    totalValue: numeric("total_value", { precision: 14, scale: 2 }).notNull(),
    referenceType: kardexRefEnum("reference_type").notNull().default("ajuste"),
    referenceId: integer("reference_id"),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("kardex_product_idx").on(table.productId, table.createdAt)],
);

/* ------------------------------------------------------------------ */
/* Relaciones                                                          */
/* ------------------------------------------------------------------ */

export const salesRelations = relations(sales, ({ many, one }) => ({
  items: many(saleItems),
  user: one(users, { fields: [sales.userId], references: [users.id] }),
}));

export const saleItemsRelations = relations(saleItems, ({ one }) => ({
  sale: one(sales, { fields: [saleItems.saleId], references: [sales.id] }),
  product: one(products, { fields: [saleItems.productId], references: [products.id] }),
}));

export const purchasesRelations = relations(purchases, ({ many, one }) => ({
  items: many(purchaseItems),
  supplier: one(suppliers, { fields: [purchases.supplierId], references: [suppliers.id] }),
}));

export const purchaseItemsRelations = relations(purchaseItems, ({ one }) => ({
  purchase: one(purchases, { fields: [purchaseItems.purchaseId], references: [purchases.id] }),
  product: one(products, { fields: [purchaseItems.productId], references: [products.id] }),
}));

export const kardexRelations = relations(kardexMovements, ({ one }) => ({
  product: one(products, { fields: [kardexMovements.productId], references: [products.id] }),
}));

/* ------------------------------------------------------------------ */
/* Tienda en línea                                                     */
/* ------------------------------------------------------------------ */

/** Una sola fila (id = 1). La tienda nace cerrada hasta que el admin la active. */
export const storeSettings = pgTable("store_settings", {
  id: integer("id").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  storeName: text("store_name").notNull().default("Mi Ferretería"),
  whatsapp: text("whatsapp").notNull().default(""),
  yapeNumber: text("yape_number").notNull().default(""),
  plinNumber: text("plin_number").notNull().default(""),
  payeeName: text("payee_name").notNull().default(""),
  bankAccount: text("bank_account").notNull().default(""),
  codEnabled: boolean("cod_enabled").notNull().default(true),
  deliveryEnabled: boolean("delivery_enabled").notNull().default(true),
  deliveryFee: numeric("delivery_fee", { precision: 14, scale: 2 }).notNull().default("8"),
  freeDeliveryFrom: numeric("free_delivery_from", { precision: 14, scale: 2 })
    .notNull()
    .default("150"),
  deliveryArea: text("delivery_area").notNull().default(""),
  pickupAddress: text("pickup_address").notNull().default(""),
  about: text("about").notNull().default(""),
  openingHours: text("opening_hours").notNull().default(""),
  businessName: text("business_name").notNull().default(""),
  ruc: text("ruc").notNull().default(""),
  businessAddress: text("business_address").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const productListings = pgTable("product_listings", {
  productId: integer("product_id")
    .primaryKey()
    .references(() => products.id, { onDelete: "cascade" }),
  hidden: boolean("hidden").notNull().default(false),
  imageUrl: text("image_url"),
  description: text("description"),
  /** Agrupa las medidas de un mismo artículo en una sola ficha de la tienda. */
  family: text("family"),
  variant: text("variant"),
  minQuantity: integer("min_quantity").notNull().default(1),
  /** Precio de lista con IGV; rige mientras coincida con el precio del producto. */
  grossPrice: numeric("gross_price", { precision: 14, scale: 4 }),
  boxQuantity: integer("box_quantity"),
  boxGrossPrice: numeric("box_gross_price", { precision: 14, scale: 4 }),
});

/** Proveedor que ofrece cada producto; las órdenes de compra solo muestran los suyos. */
export const productSuppliers = pgTable(
  "product_suppliers",
  {
    productId: integer("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => suppliers.id),
  },
  (table) => [index("product_suppliers_supplier_idx").on(table.supplierId)],
);

export const promotions = pgTable(
  "promotions",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull(),
    percent: integer("percent").notNull(),
    minTotal: numeric("min_total", { precision: 14, scale: 2 }).notNull().default("0"),
    phone: text("phone"),
    active: boolean("active").notNull().default(true),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("promotions_code_unique").on(table.code)],
);

export const onlineOrders = pgTable(
  "online_orders",
  {
    id: serial("id").primaryKey(),
    token: text("token").notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("nuevo"),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerEmail: text("customer_email"),
    customerDoc: text("customer_doc"),
    receiptType: text("receipt_type").$type<"boleta" | "factura">().notNull().default("boleta"),
    receiptChannel: text("receipt_channel")
      .$type<"whatsapp" | "correo">()
      .notNull()
      .default("whatsapp"),
    deliveryType: text("delivery_type").$type<DeliveryType>().notNull(),
    address: text("address"),
    reference: text("reference"),
    paymentMethod: text("payment_method").$type<OrderPayment>().notNull(),
    paymentRef: text("payment_ref"),
    cashTendered: numeric("cash_tendered", { precision: 14, scale: 2 }),
    notes: text("notes"),
    subtotal: numeric("subtotal", { precision: 14, scale: 2 }).notNull(),
    igv: numeric("igv", { precision: 14, scale: 2 }).notNull(),
    itemsTotal: numeric("items_total", { precision: 14, scale: 2 }).notNull(),
    discount: numeric("discount", { precision: 14, scale: 2 }).notNull().default("0"),
    deliveryFee: numeric("delivery_fee", { precision: 14, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    promoCode: text("promo_code"),
    saleId: integer("sale_id").references(() => sales.id),
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    preparedAt: timestamp("prepared_at", { withTimezone: true }),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("online_orders_token_unique").on(table.token),
    index("online_orders_status_idx").on(table.status),
    index("online_orders_phone_idx").on(table.customerPhone),
  ],
);

export const onlineOrderItems = pgTable(
  "online_order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => onlineOrders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: numeric("unit_price", { precision: 14, scale: 6 }).notNull(),
    lineSubtotal: numeric("line_subtotal", { precision: 14, scale: 2 }).notNull(),
  },
  (table) => [index("online_order_items_order_idx").on(table.orderId)],
);

/** Constancia de pago que adjunta el cliente (imagen comprimida en el navegador). */
export const orderVouchers = pgTable("order_vouchers", {
  orderId: integer("order_id")
    .primaryKey()
    .references(() => onlineOrders.id, { onDelete: "cascade" }),
  dataUrl: text("data_url").notNull(),
});

/** Orden de compra enviada a un proveedor; suma stock recién al recibirse. */
export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: serial("id").primaryKey(),
    number: text("number"),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    status: text("status").$type<"pendiente" | "parcial" | "recibida" | "anulada">().notNull().default("pendiente"),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    purchaseId: integer("purchase_id").references(() => purchases.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    receivedAt: timestamp("received_at", { withTimezone: true }),
  },
  (table) => [index("purchase_orders_status_idx").on(table.status)],
);

export const purchaseOrderItems = pgTable(
  "purchase_order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    /** Cuánto de lo pedido ya llegó y sumó al stock. */
    receivedQuantity: integer("received_quantity").notNull().default(0),
    unitCost: numeric("unit_cost", { precision: 14, scale: 4 }).notNull(),
  },
  (table) => [index("purchase_order_items_order_idx").on(table.orderId)],
);

/** Hojas del Libro de Reclamaciones virtual. */
export const complaints = pgTable(
  "complaints",
  {
    id: serial("id").primaryKey(),
    token: text("token").notNull(),
    kind: text("kind").$type<"reclamo" | "queja">().notNull(),
    name: text("name").notNull(),
    doc: text("doc").notNull(),
    address: text("address").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    guardian: text("guardian"),
    itemType: text("item_type").$type<"producto" | "servicio">().notNull(),
    itemDescription: text("item_description").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }),
    detail: text("detail").notNull(),
    request: text("request").notNull(),
    status: text("status").$type<"pendiente" | "respondido">().notNull().default("pendiente"),
    response: text("response"),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("complaints_token_unique").on(table.token)],
);

export type User = typeof users.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type Sale = typeof sales.$inferSelect;
export type SaleItem = typeof saleItems.$inferSelect;
export type Purchase = typeof purchases.$inferSelect;
export type CashMovement = typeof cashMovements.$inferSelect;
export type KardexMovement = typeof kardexMovements.$inferSelect;
