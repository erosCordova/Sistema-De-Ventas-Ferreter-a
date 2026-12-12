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
};

export type CatalogueProduct = {
  id: number;
  name: string;
  category: string;
  unit: string;
  /** Precio sin IGV, necesario para calcular igual que el servidor. */
  netPrice: number;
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
