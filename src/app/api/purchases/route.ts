import { api, queryNumber, queryValue, readJson } from "@/core/http";
import { purchaseSchema } from "@/schemas/commerce";
import { createPurchase, listPurchases, purchasesSummary } from "@/services/purchases.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const filters = {
    from: queryValue(request, "from"),
    to: queryValue(request, "to"),
    search: queryValue(request, "search"),
    status: queryValue(request, "status") as "registrada" | "anulada" | undefined,
    limit: queryNumber(request, "limit"),
  };

  if (queryValue(request, "summary") !== undefined) {
    return purchasesSummary(filters);
  }
  return listPurchases(filters);
});

export const POST = api(
  async (request, _context, user) => {
    const input = await readJson(request, purchaseSchema);
    return createPurchase(input, user!);
  },
  { roles: ["admin", "almacenero"] },
);
