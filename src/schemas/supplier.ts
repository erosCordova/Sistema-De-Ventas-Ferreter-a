import { z } from "./zod";

export const supplierSchema = z.object({
  name: z.string().trim().min(3, "Mínimo 3 caracteres").max(140),
  ruc: z
    .string()
    .trim()
    .regex(/^\d{11}$/, "El RUC debe tener 11 dígitos"),
  contactName: z.string().trim().max(120).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email("Correo inválido").optional().or(z.literal("")),
  address: z.string().trim().max(200).optional().or(z.literal("")),
  active: z.boolean().optional().default(true),
});

export const supplierUpdateSchema = supplierSchema.partial();

export const supplierProductsSchema = z.object({
  productIds: z.array(z.number().int().positive()).max(5000),
});

export type SupplierInput = z.infer<typeof supplierSchema>;
export type SupplierUpdateInput = z.infer<typeof supplierUpdateSchema>;
