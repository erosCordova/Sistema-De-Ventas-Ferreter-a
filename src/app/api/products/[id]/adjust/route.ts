import { api, readJson, routeId } from "@/core/http";
import { stockAdjustmentSchema } from "@/schemas/product";
import { adjustStock } from "@/services/products.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const POST = api(
  async (request, context, user) => {
    const id = await routeId(context as Context);
    const input = await readJson(request, stockAdjustmentSchema);
    return adjustStock(id, input.quantity, input.reason, user!);
  },
  { roles: ["admin", "almacenero"] },
);
