import { z } from "./zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(1, "Ingresa tu contraseña"),
});

/** Contraseñas que se prueban primero: cumplen la regla pero no protegen nada. */
const TOO_COMMON = [
  "1234abcd", "12345678a", "abc12345", "admin123", "admin1234", "contraseña1",
  "ferreteria1", "ferreteria123", "password1", "qwerty123",
];

export const newPasswordSchema = z
  .string()
  .min(8, "La contraseña necesita al menos 8 caracteres")
  .max(72, "La contraseña es demasiado larga")
  .regex(/^(?=.*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])(?=.*\d)/, "La contraseña debe tener letras y números")
  .refine((value) => !TOO_COMMON.includes(value.toLowerCase()), "Esa contraseña es muy fácil de adivinar");

export const userCreateSchema = z.object({
  name: z.string().trim().min(3, "Mínimo 3 caracteres").max(120),
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: newPasswordSchema,
  role: z.enum(["admin", "vendedor", "almacenero"]),
  active: z.boolean().optional().default(true),
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(3).max(120).optional(),
  role: z.enum(["admin", "vendedor", "almacenero"]).optional(),
  active: z.boolean().optional(),
  password: newPasswordSchema.optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type UserCreateInput = z.infer<typeof userCreateSchema>;
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;
