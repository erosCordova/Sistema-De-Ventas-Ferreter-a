import { api, readJson, routeId } from "@/core/http";
import { supplierUpdateSchema } from "@/schemas/supplier";
import { updateSupplier } from "@/services/suppliers.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = api(
  async (request, context) => {
    const id = await routeId(context as Context);
    const input = await readJson(request, supplierUpdateSchema);
    return updateSupplier(id, input);
  },
  { roles: ["admin", "almacenero"] },
);
