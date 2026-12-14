import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { hashPassword, passwordStamp, signToken, verifyPassword, type SessionUser } from "@/core/auth";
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

type UserRow = typeof users.$inferSelect;

function tokenFor(user: UserRow): Promise<string> {
  const session: SessionUser = { id: user.id, name: user.name, email: user.email, role: user.role };
  return signToken(session, passwordStamp(user.passwordHash));
}

/** Se compara contra esto cuando el correo no existe, para tardar lo mismo que si existiera. */
let decoy: Promise<string> | null = null;
const decoyHash = () => (decoy ??= hashPassword("cuenta-inexistente"));

export async function login(input: LoginInput) {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  const matches = await verifyPassword(input.password, user?.passwordHash ?? (await decoyHash()));
  if (!user || !matches) throw unauthorized("Correo o contraseña incorrectos");
  if (!user.active) throw unauthorized("Tu cuenta está desactivada");

  return { token: await tokenFor(user), user: toUserDto(user) };
}

/** Sesión nueva para quien acaba de cambiar su propia contraseña. */
export async function issueToken(id: number): Promise<string> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user || !user.active) throw unauthorized();
  return tokenFor(user);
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

  const demoted = input.role !== undefined && input.role !== "admin";
  if (current.role === "admin" && current.active && (demoted || input.active === false)) {
    const admins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "admin"), eq(users.active, true)));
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

/**
 * Revalida la sesión contra la base de datos: usuario activo, rol vigente y,
 * si llega la huella del token, que la contraseña no haya cambiado desde entonces.
 */
export async function getSessionUser(id: number, stamp?: string): Promise<UserDto> {
  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, id));
  if (!user || !user.active) throw unauthorized();
  if (stamp !== undefined && stamp !== passwordStamp(user.passwordHash)) throw unauthorized();
  return toUserDto(user);
}
