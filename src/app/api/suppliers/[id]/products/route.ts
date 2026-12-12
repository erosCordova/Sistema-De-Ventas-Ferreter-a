import { api, readJson, routeId } from "@/core/http";
import { supplierProductsSchema } from "@/schemas/supplier";
import { setSupplierProducts } from "@/services/suppliers.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = api(
  async (request, context) => {
    const id = await routeId(context as Context);
    const input = await readJson(request, supplierProductsSchema);
    return setSupplierProducts(id, input.productIds);
  },
  { roles: ["admin", "almacenero"] },
);
