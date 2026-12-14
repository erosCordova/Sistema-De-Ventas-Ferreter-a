import { api, queryValue } from "@/core/http";
import { cashSummary } from "@/services/cash.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) =>
  cashSummary({
    from: queryValue(request, "from"),
    to: queryValue(request, "to"),
    method: queryValue(request, "method") as
      | "efectivo"
      | "tarjeta"
      | "yape"
      | "transferencia"
      | undefined,
  }),
  { roles: ["admin", "vendedor"] },
);
