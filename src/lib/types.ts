export type Role = "admin" | "vendedor" | "almacenero";
export type PaymentMethod = "efectivo" | "tarjeta" | "yape" | "transferencia";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: Role;
};

export type UserAccount = {
  id: number;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
};

export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  /** Precio sin IGV con el que se cobra, y el precio por caja si lo tiene. */
  net: number;
  boxQuantity: number | null;
  boxNet: number | null;
  variant: string | null;
  cost: number;
  stock: number;
  minStock: number;
  active: boolean;
  lowStock: boolean;
  stockValue: number;
  margin: number;
  createdAt: string;
  supplierId: number | null;
};

export type ProductList = { data: Product[]; categories: string[] };

export type Supplier = {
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

export type SaleItem = {
  id: number;
  productId: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  unitCost: number;
};

export type Sale = {
  id: number;
  number: string | null;
  customerName: string;
  customerDoc: string | null;
  userName: string;
  subtotal: number;
  igv: number;
  total: number;
  method: PaymentMethod;
  status: "completada" | "anulada";
  createdAt: string;
  items: SaleItem[];
  totalUnits: number;
  receiptToken: string;
};

export type PurchaseItem = {
  id: number;
  productId: number;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
  lineSubtotal: number;
};

export type Purchase = {
  id: number;
  number: string | null;
  supplierId: number;
  supplierName: string;
  supplierRuc: string;
  documentType: string;
  documentNumber: string | null;
  userName: string;
  subtotal: number;
  igv: number;
  total: number;
  method: PaymentMethod;
  status: "registrada" | "anulada";
  createdAt: string;
  items: PurchaseItem[];
  totalUnits: number;
};

export type BusinessReturn = {
  id: number;
  number: string | null;
  type: "venta" | "compra";
  referenceId: number;
  referenceNumber: string | null;
  reason: string;
  total: number;
  userName: string;
  createdAt: string;
  items: { id: number; productId: number; sku: string; name: string; quantity: number; unitPrice: number; lineSubtotal: number }[];
};

export type CashMovement = {
  id: number;
  kind: "ingreso" | "egreso";
  method: PaymentMethod;
  amount: number;
  concept: string;
  source: "venta" | "compra" | "devolucion" | "manual";
  referenceId: number | null;
  userName: string;
  createdAt: string;
};

export type CashSummary = {
  range: { from: string; to: string };
  totalIncome: number;
  totalExpense: number;
  net: number;
  byMethod: { method: PaymentMethod; income: number; expense: number; net: number }[];
  count: number;
};

export type KardexMovement = {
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

export type KardexDetail = {
  product: Product;
  movements: KardexMovement[];
  totals: {
    entries: number;
    exits: number;
    initialBalance: number;
    finalBalance: number;
    stockValue: number;
  };
};

export type Dashboard = {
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
  recentSales: {
    id: number;
    number: string | null;
    customerName: string;
    total: number;
    createdAt: string;
    method: PaymentMethod;
    status: string;
  }[];
  latestKardex: {
    id: number;
    productName: string;
    sku: string;
    kind: string;
    quantity: number;
    balance: number;
    reason: string;
    createdAt: string;
  }[];
  inventory: { products: number; units: number; value: number; lowStockCount: number };
};

export type CustomerEntry = {
  kind: "venta" | "pedido";
  label: string;
  date: string;
  total: number;
  channel: "caja" | "linea";
  status: string;
  /** Página pública del comprobante o del pedido. */
  path: string;
};

export type Customer = {
  id: number;
  name: string;
  doc: string | null;
  phone: string | null;
  email: string | null;
  purchases: number;
  total: number;
  openOrders: number;
  lastAt: string;
  history: CustomerEntry[];
};

export type CustomerList = {
  customers: Customer[];
  anonymousSales: number;
  anonymousTotal: number;
};

export type ReportSale = {
  number: string;
  createdAt: string;
  customerName: string;
  customerDoc: string | null;
  method: string;
  channel: "caja" | "linea";
  status: "completada" | "anulada";
  subtotal: number;
  igv: number;
  total: number;
  refunded: number;
};

export type Report = {
  from: string;
  to: string;
  grouping: "dia" | "mes";
  summary: {
    salesCount: number;
    voidedCount: number;
    gross: number;
    refunded: number;
    net: number;
    igv: number;
    ticket: number;
    profit: number;
    unitsWithoutCost: number;
    onlineCount: number;
    onlineTotal: number;
    counterCount: number;
    counterTotal: number;
    deliveryFees: number;
  };
  series: { key: string; total: number; count: number }[];
  byMethod: { method: string; count: number; total: number }[];
  topProducts: { productId: number; name: string; sku: string; units: number; total: number; profit: number }[];
  sales: ReportSale[];
};
