import { api, queryNumber, queryValue, readJson } from "@/core/http";
import { cashMovementSchema } from "@/schemas/cash";
import { createCashMovement, listCashMovements } from "@/services/cash.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) =>
  listCashMovements({
    from: queryValue(request, "from"),
    to: queryValue(request, "to"),
    method: queryValue(request, "method") as
      | "efectivo"
      | "tarjeta"
      | "yape"
      | "transferencia"
      | undefined,
    kind: queryValue(request, "kind") as "ingreso" | "egreso" | undefined,
    limit: queryNumber(request, "limit"),
  }),
  { roles: ["admin", "vendedor"] },
);

export const POST = api(
  async (request, _context, user) => {
    const input = await readJson(request, cashMovementSchema);
    return createCashMovement(input, user!);
  },
  { roles: ["admin"] },
);
