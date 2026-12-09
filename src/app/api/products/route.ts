import { api, queryBoolean, queryValue, readJson } from "@/core/http";
import { productSchema } from "@/schemas/product";
import { createProduct, listProducts } from "@/services/products.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) =>
  listProducts({
    search: queryValue(request, "search"),
    category: queryValue(request, "category"),
    lowStock: queryBoolean(request, "lowStock"),
    includeInactive: queryBoolean(request, "includeInactive"),
  }),
);

export const POST = api(
  async (request) => {
    const input = await readJson(request, productSchema);
    return createProduct(input);
  },
  { roles: ["admin", "almacenero"] },
);
