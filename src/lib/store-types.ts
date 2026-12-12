/** Formas de los datos de la tienda que viajan entre la API y el navegador. */
import type { DeliveryType, OrderPayment, OrderStatus } from "@/core/store";

export type StoreSettings = {
  enabled: boolean;
  storeName: string;
  whatsapp: string;
  yapeNumber: string;
  plinNumber: string;
  payeeName: string;
  bankAccount: string;
  codEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryFee: number;
  freeDeliveryFrom: number;
  deliveryArea: string;
  pickupAddress: string;
  about: string;
  openingHours: string;
  businessName: string;
  ruc: string;
  businessAddress: string;
};

export type Complaint = {
  id: number;
  number: string;
  kind: "reclamo" | "queja";
  name: string;
  doc: string;
  address: string;
  phone: string;
  email: string;
  guardian: string | null;
  itemType: "producto" | "servicio";
  itemDescription: string;
  amount: number | null;
  detail: string;
  request: string;
  status: "pendiente" | "respondido";
  response: string | null;
  respondedAt: string | null;
  createdAt: string;
};

export type CatalogueProduct = {
  id: number;
  name: string;
  category: string;
  unit: string;
  /** Precio sin IGV, necesario para calcular igual que el servidor. */
  netPrice: number;
  /** Desde cuántas unidades rige el precio por caja, y ese precio sin IGV. */
  boxQuantity: number | null;
  boxNetPrice: number | null;
  minQuantity: number;
  /** Las medidas de una misma familia se muestran en una sola ficha. */
  family: string | null;
  variant: string | null;
  available: number;
  imageUrl: string | null;
  description: string | null;
};

export type Catalogue = {
  store: StoreSettings;
  categories: string[];
  products: CatalogueProduct[];
};

export type Promo = { code: string; percent: number; minTotal: number };

export type OrderReceipt = { token: string; number: string; total: number };

export type OrderItem = {
  productId: number;
  name: string;
  unit: string;
  quantity: number;
  /** Importe de la línea con IGV. */
  amount: number;
};

export type PublicOrder = {
  number: string;
  status: OrderStatus;
  customerName: string;
  customerDoc: string | null;
  receiptType: "boleta" | "factura";
  deliveryType: DeliveryType;
  paymentMethod: OrderPayment;
  items: OrderItem[];
  itemsTotal: number;
  igv: number;
  discount: number;
  deliveryFee: number;
  total: number;
  cashTendered: number | null;
  saleNumber: string | null;
  createdAt: string;
  confirmedAt: string | null;
  preparedAt: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  store: { storeName: string; whatsapp: string; pickupAddress: string };
};

export type PublicReceipt = {
  number: string;
  createdAt: string;
  customerName: string;
  customerDoc: string | null;
  method: string;
  status: "completada" | "anulada";
  lines: { name: string; unit: string; quantity: number; amount: number }[];
  subtotal: number;
  igv: number;
  total: number;
  deliveryFee: number;
  orderNumber: string | null;
  refunded: number;
  store: { storeName: string; businessName: string; ruc: string; businessAddress: string; whatsapp: string };
};

export type AdminOrder = Omit<PublicOrder, "store"> & {
  id: number;
  token: string;
  customerPhone: string;
  customerEmail: string | null;
  receiptChannel: "whatsapp" | "correo";
  address: string | null;
  reference: string | null;
  paymentRef: string | null;
  notes: string | null;
  promoCode: string | null;
  hasVoucher: boolean;
};

export type Listing = {
  productId: number;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  reserved: number;
  active: boolean;
  hidden: boolean;
  imageUrl: string;
  description: string;
};

export type Promotion = {
  id: number;
  code: string;
  percent: number;
  minTotal: number;
  phone: string | null;
  active: boolean;
  expiresAt: string | null;
};

export type PurchaseOrder = {
  id: number;
  number: string;
  supplierId: number;
  supplierName: string;
  status: "pendiente" | "parcial" | "recibida" | "anulada";
  total: number;
  createdAt: string;
  receivedAt: string | null;
  items: {
    productId: number;
    sku: string;
    name: string;
    unit: string;
    quantity: number;
    receivedQuantity: number;
    unitCost: number;
  }[];
};
