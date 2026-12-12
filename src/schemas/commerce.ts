import { z } from "zod";

export const saleItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive("La cantidad debe ser mayor a cero").max(100_000),
});

export const saleSchema = z.object({
  customerName: z.string().trim().max(140).optional().default("Cliente varios"),
  customerDoc: z.string().trim().max(20).optional().or(z.literal("")),
  method: z.enum(["efectivo", "tarjeta", "yape", "transferencia"]).default("efectivo"),
  items: z.array(saleItemSchema).min(1, "Agrega al menos un producto"),
});

export const purchaseItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive("La cantidad debe ser mayor a cero").max(100_000),
  unitCost: z.coerce.number().min(0, "El costo no puede ser negativo").max(10_000_000),
});

export const purchaseSchema = z.object({
  supplierId: z.coerce.number().int().positive("Selecciona un proveedor"),
  documentType: z.enum(["Factura", "Boleta", "Guía", "Otro"]).default("Factura"),
  documentNumber: z.string().trim().max(30).optional().or(z.literal("")),
  method: z.enum(["efectivo", "tarjeta", "yape", "transferencia"]).default("efectivo"),
  items: z.array(purchaseItemSchema).min(1, "Agrega al menos un producto"),
});

export const purchaseOrderSchema = z.object({
  supplierId: z.coerce.number().int().positive("Selecciona un proveedor"),
  items: z.array(purchaseItemSchema).min(1, "Agrega al menos un producto"),
});

export const purchaseOrderActionSchema = z.discriminatedUnion("action", [
  z.object({
    // Se llama distinto a la antigua «recibir» para que un servidor sin actualizar
    // rechace el pedido en vez de sumar toda la orden.
    action: z.literal("recepcionar"),
    /** Lo que llegó ahora, por producto. Lo que no se marca no suma. */
    items: z
      .array(
        z.object({
          productId: z.coerce.number().int().positive(),
          quantity: z.coerce.number().int().min(0, "La cantidad no puede ser negativa").max(100_000),
        }),
      )
      .min(1, "Marca lo que llegó"),
    /** true: lo que falta ya no va a llegar y la orden se cierra. */
    closeRest: z.boolean().default(false),
    documentType: z.enum(["Factura", "Boleta", "Guía", "Otro"]).default("Factura"),
    documentNumber: z.string().trim().max(30).default(""),
    method: z.enum(["efectivo", "tarjeta", "yape", "transferencia"]).default("efectivo"),
  }),
  z.object({ action: z.literal("cerrar") }),
  z.object({ action: z.literal("anular") }),
]);

export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;
export type PurchaseOrderAction = z.infer<typeof purchaseOrderActionSchema>;

export const returnSchema = z.object({
  type: z.enum(["venta", "compra"]),
  referenceId: z.coerce.number().int().positive(),
  reason: z.string().trim().min(4, "Indica el motivo de la devolución").max(200),
  method: z.enum(["efectivo", "tarjeta", "yape", "transferencia"]).default("efectivo"),
  items: z.array(saleItemSchema).min(1, "Selecciona al menos un producto a devolver"),
});

export type SaleInput = z.infer<typeof saleSchema>;
export type PurchaseInput = z.infer<typeof purchaseSchema>;
export type ReturnInput = z.infer<typeof returnSchema>;
