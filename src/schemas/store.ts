import { z } from "zod";
import { DELIVERY_TYPES, ORDER_PAYMENTS, normalizePhone } from "@/core/store";

const text = (max: number) => z.string().trim().max(max);

const phone = z
  .string()
  .trim()
  .max(20)
  .transform((value, context) => {
    const normalized = normalizePhone(value);
    if (!normalized) {
      context.addIssue({ code: "custom", message: "Celular de 9 dígitos que empiece en 9" });
      return z.NEVER;
    }
    return normalized;
  });

const optionalPhone = z.union([z.literal(""), phone]);

/** Imagen como data URL: solo JPG, PNG o WebP y con tamaño acotado. */
const voucher = z
  .string()
  .max(900_000, "La imagen es demasiado grande")
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/, "Sube una imagen JPG, PNG o WebP")
  .refine(
    // Comprueba la firma del archivo, no solo el tipo que declara.
    (value) => /^data:image\/(jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo|webp;base64,UklGR)/.test(value),
    "El archivo no es una imagen válida",
  );

export const orderCreateSchema = z
  .object({
    customerName: text(120).min(3, "Escribe tu nombre"),
    customerPhone: phone,
    customerEmail: z.union([z.literal(""), z.string().trim().toLowerCase().email("Correo inválido").max(160)]).default(""),
    customerDoc: z.union([z.literal(""), z.string().trim().regex(/^(\d{8}|\d{11})$/, "DNI de 8 o RUC de 11 dígitos")]).default(""),
    receiptType: z.enum(["boleta", "factura"]).default("boleta"),
    receiptChannel: z.enum(["whatsapp", "correo"]).default("whatsapp"),
    deliveryType: z.enum(DELIVERY_TYPES),
    address: text(200).default(""),
    reference: text(200).default(""),
    paymentMethod: z.enum(ORDER_PAYMENTS),
    paymentRef: text(40).default(""),
    voucher: voucher.optional(),
    cashTendered: z.number().positive().max(100_000).optional(),
    promoCode: text(30).default(""),
    notes: text(300).default(""),
    acceptPrivacy: z.literal(true, { message: "Debes aceptar el uso de tus datos" }),
    items: z
      .array(z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(999) }))
      .min(1, "Agrega al menos un producto")
      .max(60),
  })
  .superRefine((value, context) => {
    const issue = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message });

    if (value.deliveryType === "delivery" && value.address.length < 8) {
      issue("address", "Escribe la dirección de entrega");
    }
    if (value.receiptType === "factura" && value.customerDoc.length !== 11) {
      issue("customerDoc", "La factura necesita un RUC de 11 dígitos");
    }
    if (value.receiptChannel === "correo" && !value.customerEmail) {
      issue("customerEmail", "Escribe el correo donde quieres recibirlo");
    }
    if (value.paymentMethod !== "contraentrega" && !value.voucher && value.paymentRef.length < 4) {
      issue("paymentRef", "Sube la constancia o escribe el número de operación");
    }
  });

export const promoCheckSchema = z.object({
  code: text(30).min(3),
  phone: optionalPhone.default(""),
});

export const orderActionSchema = z.object({
  action: z.enum(["confirmar", "preparar", "despachar", "entregar", "cancelar"]),
  /** Cómo se cobró un pedido contraentrega. */
  collectedWith: z.enum(["efectivo", "yape"]).default("efectivo"),
  reason: text(200).default(""),
});

export const storeSettingsSchema = z.object({
  about: text(600).default(""),
  openingHours: text(120).default(""),
  businessName: text(120).default(""),
  ruc: z.union([z.literal(""), z.string().trim().regex(/^\d{11}$/, "El RUC tiene 11 dígitos")]).default(""),
  businessAddress: text(200).default(""),
  enabled: z.boolean(),
  storeName: text(60).min(2, "Escribe el nombre de la tienda"),
  whatsapp: optionalPhone,
  yapeNumber: optionalPhone,
  plinNumber: optionalPhone,
  payeeName: text(80),
  bankAccount: text(120),
  codEnabled: z.boolean(),
  deliveryEnabled: z.boolean(),
  deliveryFee: z.coerce.number().min(0).max(1000),
  freeDeliveryFrom: z.coerce.number().min(0).max(100_000),
  deliveryArea: text(160),
  pickupAddress: text(160),
});

export const listingSchema = z.object({
  hidden: z.boolean(),
  imageUrl: z.union([z.literal(""), z.string().trim().url().max(500).startsWith("https://", "Usa una dirección https://")]),
  description: text(240),
});

export const promotionSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,30}$/, "4 a 30 letras, números o guiones"),
  percent: z.coerce.number().int().min(1).max(50),
  minTotal: z.coerce.number().min(0).max(100_000).default(0),
  phone: optionalPhone.default(""),
  /** Último día de validez, AAAA-MM-DD. */
  expiresOn: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).default(""),
});

export const promotionUpdateSchema = z.object({ active: z.boolean() });

export const catalogImportSchema = z.object({
  marginPercent: z.coerce.number().min(0, "El recargo no puede ser negativo").max(300),
  initialStock: z.coerce.number().int("Usa un número entero").min(0).max(100_000),
});

export type OrderCreateInput = z.infer<typeof orderCreateSchema>;
export const complaintSchema = z.object({
  kind: z.enum(["reclamo", "queja"]),
  name: text(120).min(3, "Escribe tu nombre completo"),
  doc: z.string().trim().regex(/^[A-Za-z0-9]{8,12}$/, "Escribe tu DNI o carné de extranjería"),
  address: text(200).min(5, "Escribe tu domicilio"),
  phone,
  email: z.email("Correo no válido").max(160),
  guardian: text(120).default(""),
  itemType: z.enum(["producto", "servicio"]),
  itemDescription: text(200).min(3, "Indica el producto o servicio"),
  amount: z.coerce.number().min(0).max(1_000_000).optional(),
  detail: text(1500).min(10, "Cuéntanos qué pasó"),
  request: text(800).min(5, "Indica qué solución pides"),
  acceptPrivacy: z.literal(true, { error: "Debes aceptar el uso de tus datos" }),
});

export const complaintReplySchema = z.object({
  response: text(1500).min(10, "Escribe la respuesta"),
});

export type ComplaintInput = z.infer<typeof complaintSchema>;
export type OrderActionInput = z.infer<typeof orderActionSchema>;
export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;
export type ListingInput = z.infer<typeof listingSchema>;
export type PromotionInput = z.infer<typeof promotionSchema>;
