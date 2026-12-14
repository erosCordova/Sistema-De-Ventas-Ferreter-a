import { ZodError, type ZodType } from "zod";
import { bearerToken, verifyToken, type Role, type SessionUser } from "./auth";
import { getSessionUser } from "@/services/auth.service";
import { AppError, badRequest, forbidden, unauthorized } from "./errors";
import { env } from "./env";
import { ensureDatabase } from "@/db/bootstrap";

export type RouteParams = { params: Promise<Record<string, string>> };
export type ApiHandler = (
  request: Request,
  context: RouteParams,
  user: SessionUser | null,
) => Promise<unknown>;

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  const allowed =
    !origin || env.corsOrigins.length === 0 || env.corsOrigins.includes(origin.replace(/\/$/, ""));

  return {
    "Access-Control-Allow-Origin": allowed ? origin ?? "*" : env.corsOrigins[0] ?? "",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function withCors(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request))) {
    if (value) headers.set(key, value);
  }
  return new Response(response.body, { status: response.status, headers });
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    // Traen datos de clientes: ningún navegador ni intermediario debe guardarlos.
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function errorResponse(error: unknown, request: Request): Response {
  if (error instanceof AppError) {
    return withCors(
      json({ error: { message: error.message, code: error.code, details: error.details } }, error.status),
      request,
    );
  }
  if (error instanceof ZodError) {
    return withCors(
      json(
        {
          error: {
            message: "Datos inválidos",
            code: "validacion",
            details: error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          },
        },
        422,
      ),
      request,
    );
  }
  console.error("[api]", error);
  // En producción el detalle queda solo en el registro del servidor.
  if (env.isProduction) {
    return withCors(
      json({ error: { message: "Ocurrió un error interno. Inténtalo de nuevo.", code: "interno" } }, 500),
      request,
    );
  }
  const cause = (error as { cause?: unknown })?.cause;
  const causeMessage = cause instanceof Error ? cause.message : undefined;
  const message = error instanceof Error ? error.message : "Error inesperado";
  return withCors(
    json(
      {
        error: {
          message: `Error interno: ${message}${causeMessage ? ` (${causeMessage})` : ""}`,
          code: "interno",
        },
      },
      500,
    ),
    request,
  );
}

/**
 * Envoltorio único de los route handlers: CORS, base de datos lista,
 * autenticación JWT por rol y traducción de errores a JSON.
 */
export function api(
  handler: ApiHandler,
  options: { roles?: Role[]; public?: boolean; skipBootstrap?: boolean } = {},
) {
  return async (request: Request, context: RouteParams): Promise<Response> => {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      if (!options.skipBootstrap) await ensureDatabase();

      let user: SessionUser | null = null;
      // Las rutas públicas ignoran el token: una sesión vencida guardada en el
      // navegador no debe impedir que alguien compre en la tienda.
      const token = options.public ? null : bearerToken(request);
      if (token) {
        const claims = await verifyToken(token);
        // Revalida estado y rol contra PostgreSQL en cada petición protegida.
        user = await getSessionUser(claims.id, claims.stamp);
      }

      if (!options.public) {
        if (!user) throw unauthorized();
        if (options.roles && !options.roles.includes(user.role)) throw forbidden();
      }

      const result = await handler(request, context, user);
      if (result instanceof Response) return withCors(result, request);
      return withCors(json(result ?? { ok: true }), request);
    } catch (error) {
      return errorResponse(error, request);
    }
  };
}

const MAX_JSON_BYTES = 200_000;

/** Lee el cuerpo cortando apenas pasa del tope, aunque no declare su tamaño. */
async function readText(request: Request, maxBytes: number): Promise<string> {
  const tooLarge = () => new AppError(413, "El envío es demasiado grande.", "muy_grande");
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

export async function readJson<T>(
  request: Request,
  schema: ZodType<T>,
  maxBytes = MAX_JSON_BYTES,
): Promise<T> {
  const text = await readText(request, maxBytes);
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw badRequest("El cuerpo de la petición debe ser JSON válido");
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(422, "Datos inválidos", "validacion", {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }
  return parsed.data;
}

export function query(request: Request): URLSearchParams {
  return new URL(request.url).searchParams;
}

export function queryValue(request: Request, key: string): string | undefined {
  const value = query(request).get(key);
  return value === null || value === "" ? undefined : value;
}

export function queryBoolean(request: Request, key: string): boolean | undefined {
  const value = queryValue(request, key);
  if (value === undefined) return undefined;
  return ["1", "true", "si", "sí", "yes"].includes(value.toLowerCase());
}

export function queryNumber(request: Request, key: string): number | undefined {
  const value = queryValue(request, key);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function routeId(context: RouteParams): Promise<number> {
  const params = await context.params;
  const id = Number(params.id ?? params.productId ?? params.referenceId);
  if (!Number.isInteger(id) || id <= 0) throw badRequest("Identificador inválido");
  return id;
}
