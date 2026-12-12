/** Libro de Reclamaciones virtual. */
import { randomBytes } from "node:crypto";
import { count, desc, eq, gte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { complaints } from "@/db/schema";
import { AppError, notFound } from "@/core/errors";
import { toNumber } from "@/core/money";
import type { ComplaintInput } from "@/schemas/store";
import type { Complaint } from "@/lib/store-types";

/** Freno global contra envíos automatizados: hojas por hora. */
const MAX_PER_HOUR = 20;

const toDto = (row: typeof complaints.$inferSelect): Complaint => ({
  id: row.id,
  number: `R-${String(row.id).padStart(6, "0")}`,
  kind: row.kind,
  name: row.name,
  doc: row.doc,
  address: row.address,
  phone: row.phone,
  email: row.email,
  guardian: row.guardian,
  itemType: row.itemType,
  itemDescription: row.itemDescription,
  amount: row.amount === null ? null : toNumber(row.amount),
  detail: row.detail,
  request: row.request,
  status: row.status,
  response: row.response,
  respondedAt: row.respondedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

export async function createComplaint(input: ComplaintInput) {
  const db = await getDb();
  const [recent] = await db
    .select({ total: count() })
    .from(complaints)
    .where(gte(complaints.createdAt, new Date(Date.now() - 60 * 60 * 1000)));
  if ((recent?.total ?? 0) >= MAX_PER_HOUR) {
    throw new AppError(429, "Hay muchos envíos en este momento. Prueba en unos minutos.", "demasiadas_solicitudes");
  }

  const [row] = await db
    .insert(complaints)
    .values({
      token: randomBytes(18).toString("base64url"),
      kind: input.kind,
      name: input.name,
      doc: input.doc,
      address: input.address,
      phone: input.phone,
      email: input.email,
      guardian: input.guardian || null,
      itemType: input.itemType,
      itemDescription: input.itemDescription,
      amount: input.amount === undefined ? null : String(input.amount),
      detail: input.detail,
      request: input.request,
    })
    .returning();
  return { token: row.token };
}

export async function getComplaintByToken(token: string): Promise<Complaint> {
  const db = await getDb();
  const [row] = await db.select().from(complaints).where(eq(complaints.token, token));
  if (!row) throw notFound("No encontramos esa hoja de reclamación");
  return toDto(row);
}

export async function listComplaints(): Promise<Complaint[]> {
  const db = await getDb();
  const rows = await db.select().from(complaints).orderBy(desc(complaints.id)).limit(200);
  return rows.map(toDto);
}

export async function replyComplaint(id: number, response: string): Promise<Complaint> {
  const db = await getDb();
  const [row] = await db
    .update(complaints)
    .set({ response, status: "respondido", respondedAt: new Date() })
    .where(eq(complaints.id, id))
    .returning();
  if (!row) throw notFound("Reclamo no encontrado");
  return toDto(row);
}
