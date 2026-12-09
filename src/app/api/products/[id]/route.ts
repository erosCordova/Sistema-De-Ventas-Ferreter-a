import { api, readJson, routeId } from "@/core/http";
import { productUpdateSchema } from "@/schemas/product";
import { getProduct, updateProduct } from "@/services/products.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = api(async (_request, context) => getProduct(await routeId(context as Context)));

export const PATCH = api(
  async (request, context) => {
    const id = await routeId(context as Context);
    const input = await readJson(request, productUpdateSchema);
    return updateProduct(id, input);
  },
  { roles: ["admin", "almacenero"] },
);
