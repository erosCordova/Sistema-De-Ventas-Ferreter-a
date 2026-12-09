import { z } from "zod";

export const roleSchema = z.enum(["admin", "vendedor", "almacenero"]);
export const paymentMethodSchema = z.enum(["efectivo", "tarjeta", "yape", "transferencia"]);

export const idParamSchema = z.coerce.number().int().positive();

export const dateRangeSchema = z.object({
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

export type PaymentMethod = z.infer<typeof paymentMethodSchema>;
export type Role = z.infer<typeof roleSchema>;
