/**
 * Enlace del comprobante que se envía al cliente. El identificador de la venta va
 * firmado con HMAC: el enlace no se puede adivinar ni cambiar de número, y no hace
 * falta guardar nada en la base de datos. Solo se usa en el servidor.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const SIGNATURE_LENGTH = 22; // 132 bits en base64url

function sign(saleId: number): string {
  if (!env.jwtSecret) throw new Error("Falta JWT_SECRET para firmar comprobantes");
  return createHmac("sha256", env.jwtSecret)
    .update(`comprobante:v1:${saleId}`)
    .digest("base64url")
    .slice(0, SIGNATURE_LENGTH);
}

export function receiptToken(saleId: number): string {
  return `${saleId}.${sign(saleId)}`;
}

/** Devuelve el id de la venta solo si la firma es la correcta. */
export function readReceiptToken(token: string): number | null {
  const match = /^([1-9]\d{0,9})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!match) return null;
  const saleId = Number(match[1]);
  if (saleId > 2_147_483_647) return null;
  const expected = Buffer.from(sign(saleId));
  const received = Buffer.from(match[2]);
  return timingSafeEqual(expected, received) ? saleId : null;
}
