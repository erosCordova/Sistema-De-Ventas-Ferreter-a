import { api, json, queryValue } from "@/core/http";
import { databaseStatus } from "@/db/bootstrap";
import { DDL_VERSION } from "@/db/generated/ddl";

export const dynamic = "force-dynamic";

/**
 * Healthcheck de Render y diagnóstico del frontend.
 * - Responde 200 en cuanto la base es alcanzable (el esquema se aplica en
 *   segundo plano para no agotar el timeout del healthcheck).
 * - Con `?full=1` espera a que el esquema y la semilla estén completos.
 */
export const GET = api(
  async (request) => {
    const wait = queryValue(request, "full") === "1";
    const status = await databaseStatus({ wait });

    return json(
      {
        service: "kardex-api",
        status: status.reachable ? (status.ready ? "ok" : "inicializando") : "degradado",
        version: DDL_VERSION,
        database: status,
        timestamp: new Date().toISOString(),
      },
      status.reachable ? 200 : 503,
    );
  },
  { public: true, skipBootstrap: true },
);
