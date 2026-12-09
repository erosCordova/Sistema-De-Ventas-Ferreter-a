import { api, queryBoolean, queryValue, readJson } from "@/core/http";
import { supplierSchema } from "@/schemas/supplier";
import { createSupplier, listSuppliers } from "@/services/suppliers.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) =>
  listSuppliers({
    search: queryValue(request, "search"),
    includeInactive: queryBoolean(request, "includeInactive"),
  }),
);

export const POST = api(
  async (request) => {
    const input = await readJson(request, supplierSchema);
    return createSupplier(input);
  },
  { roles: ["admin", "almacenero"] },
);
