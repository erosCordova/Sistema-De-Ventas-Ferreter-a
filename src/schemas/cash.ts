import { z } from "zod";

export const cashMovementSchema = z.object({
  kind: z.enum(["ingreso", "egreso"]),
  method: z.enum(["efectivo", "tarjeta", "yape", "transferencia"]),
  amount: z.coerce.number().positive("El monto debe ser mayor a cero").max(10_000_000),
  concept: z.string().trim().min(4, "Describe el movimiento").max(160),
});

export type CashMovementInput = z.infer<typeof cashMovementSchema>;
