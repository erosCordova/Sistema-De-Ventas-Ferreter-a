import { api, queryNumber, queryValue, readJson } from "@/core/http";
import { saleSchema } from "@/schemas/commerce";
import { createSale, listSales, salesSummary } from "@/services/sales.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const filters = {
    from: queryValue(request, "from"),
    to: queryValue(request, "to"),
    search: queryValue(request, "search"),
    status: queryValue(request, "status") as "completada" | "anulada" | undefined,
    limit: queryNumber(request, "limit"),
  };

  if (queryValue(request, "summary") !== undefined) {
    return salesSummary(filters);
  }
  return listSales(filters);
});

export const POST = api(
  async (request, _context, user) => {
    const input = await readJson(request, saleSchema);
    return createSale(input, user!);
  },
  { roles: ["admin", "vendedor"] },
);
