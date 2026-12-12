/**
 * Límite de intentos en memoria. Suficiente para una sola instancia (Render
 * gratis); se reinicia con el servicio.
 */
import { AppError } from "./errors";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const MAX_KEYS = 5000;

function current(key: string, now: number): Bucket | undefined {
  const bucket = buckets.get(key);
  if (bucket && bucket.resetAt <= now) {
    buckets.delete(key);
    return undefined;
  }
  return bucket;
}

const tooMany = () =>
  new AppError(429, "Demasiados intentos. Espera unos minutos y vuelve a probar.", "demasiadas_solicitudes");

export function assertWithinLimit(key: string, limit: number, now = Date.now()): void {
  if ((current(key, now)?.count ?? 0) >= limit) throw tooMany();
}

export function recordHit(key: string, windowMs: number, now = Date.now()): void {
  const bucket = current(key, now);
  if (bucket) {
    bucket.count += 1;
    return;
  }
  if (buckets.size >= MAX_KEYS) {
    const oldest = buckets.keys().next().value;
    if (oldest !== undefined) buckets.delete(oldest);
  }
  buckets.set(key, { count: 1, resetAt: now + windowMs });
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): void {
  assertWithinLimit(key, limit, now);
  recordHit(key, windowMs, now);
}

export function clearHits(key: string): void {
  buckets.delete(key);
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "desconocida";
}
