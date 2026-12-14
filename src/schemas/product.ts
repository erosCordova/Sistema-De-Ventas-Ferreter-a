import { z } from "./zod";

export const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, "Mínimo 2 caracteres")
    .max(40)
    .regex(/^[A-Za-z0-9._-]+$/, "Solo letras, números, punto, guion y guion bajo"),
  name: z.string().trim().min(3, "Mínimo 3 caracteres").max(140),
  category: z.string().trim().min(2).max(60).default("General"),
  unit: z.string().trim().min(1).max(10).default("UND"),
  price: z.coerce.number().min(0, "El precio no puede ser negativo").max(10_000_000),
  minStock: z.coerce.number().int().min(0).max(1_000_000).default(0),
  active: z.boolean().optional().default(true),
  /** `null` quita el proveedor; si no llega, no se toca. */
  supplierId: z.number().int().positive().nullable().optional(),
});

export const productUpdateSchema = productSchema.partial().extend({
  price: z.coerce.number().min(0).max(10_000_000).optional(),
});

export const stockAdjustmentSchema = z.object({
  quantity: z.coerce
    .number()
    .int()
    .refine((value) => value !== 0, "La cantidad debe ser distinta de cero"),
  reason: z.string().trim().min(4, "Indica el motivo del ajuste").max(160),
});

export type ProductInput = z.infer<typeof productSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;
