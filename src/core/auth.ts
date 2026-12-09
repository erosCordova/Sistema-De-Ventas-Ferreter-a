import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { env } from "./env";
import { unauthorized } from "./errors";

export type Role = "admin" | "vendedor" | "almacenero";

export type SessionUser = {
  id: number;
  name: string;
  email: string;
  role: Role;
};

const secret = new TextEncoder().encode(env.jwtSecret);

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function signToken(user: SessionUser): Promise<string> {
  return new SignJWT({ name: user.name, email: user.email, role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(user.id))
    .setIssuer(env.jwtIssuer)
    .setIssuedAt()
    .setExpirationTime(env.tokenTtl)
    .sign(secret);
}

export async function verifyToken(token: string): Promise<SessionUser> {
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: env.jwtIssuer });
    const id = Number(payload.sub);
    const role = payload.role as Role;
    if (!Number.isInteger(id) || !role) throw new Error("payload incompleto");
    return {
      id,
      name: String(payload.name ?? ""),
      email: String(payload.email ?? ""),
      role,
    };
  } catch {
    throw unauthorized();
  }
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}
