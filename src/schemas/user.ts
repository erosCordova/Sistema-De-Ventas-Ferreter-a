import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(1, "Ingresa tu contraseña"),
});

export const userCreateSchema = z.object({
  name: z.string().trim().min(3, "Mínimo 3 caracteres").max(120),
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(6, "Mínimo 6 caracteres").max(72),
  role: z.enum(["admin", "vendedor", "almacenero"]),
  active: z.boolean().optional().default(true),
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  role: z.enum(["admin", "vendedor", "almacenero"]).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).max(72).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type UserCreateInput = z.infer<typeof userCreateSchema>;
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;
