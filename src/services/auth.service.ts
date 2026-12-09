import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { hashPassword, signToken, verifyPassword, type SessionUser } from "@/core/auth";
import { unauthorized, conflict, notFound } from "@/core/errors";
import type { LoginInput, UserCreateInput, UserUpdateInput } from "@/schemas/user";

export type UserDto = {
  id: number;
  name: string;
  email: string;
  role: SessionUser["role"];
  active: boolean;
  createdAt: string;
};

function toUserDto(row: typeof users.$inferSelect): UserDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function login(input: LoginInput) {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw unauthorized("Correo o contraseña incorrectos");
  }
  if (!user.active) throw unauthorized("Tu cuenta está desactivada");

  const session: SessionUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };

  return { token: await signToken(session), user: toUserDto(user) };
}

export async function listUsers(): Promise<UserDto[]> {
  const db = await getDb();
  const rows = await db.select().from(users).orderBy(users.name);
  return rows.map(toUserDto);
}

export async function createUser(input: UserCreateInput): Promise<UserDto> {
  const db = await getDb();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
  if (existing) throw conflict("Ya existe un usuario con ese correo");

  const [created] = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      role: input.role,
      active: input.active ?? true,
      passwordHash: await hashPassword(input.password),
    })
    .returning();

  return toUserDto(created);
}

export async function updateUser(id: number, input: UserUpdateInput): Promise<UserDto> {
  const db = await getDb();
  const [current] = await db.select().from(users).where(eq(users.id, id));
  if (!current) throw notFound("Usuario no encontrado");

  if (current.role === "admin" && (input.role && input.role !== "admin" || input.active === false)) {
    const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
    if (admins.length <= 1) throw conflict("Debe existir al menos un administrador activo");
  }

  const [updated] = await db
    .update(users)
    .set({
      name: input.name ?? current.name,
      role: input.role ?? current.role,
      active: input.active ?? current.active,
      ...(input.password ? { passwordHash: await hashPassword(input.password) } : {}),
    })
    .where(eq(users.id, id))
    .returning();

  return toUserDto(updated);
}

/** Revalida la sesión contra la base de datos (usuario activo y rol vigente). */
export async function getSessionUser(id: number): Promise<UserDto> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user || !user.active) throw unauthorized();
  return toUserDto(user);
}
