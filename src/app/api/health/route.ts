import { api, json } from "@/core/http";
import { databaseStatus } from "@/db/bootstrap";
import { DDL_VERSION } from "@/db/generated/ddl";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const status = await databaseStatus();
  return json(
    {
      service: "kardex-api",
      status: status.ready ? "ok" : "degradado",
      version: DDL_VERSION,
      database: status,
      timestamp: new Date().toISOString(),
    },
    status.ready ? 200 : 503,
  );
}, { public: true, skipBootstrap: true });
