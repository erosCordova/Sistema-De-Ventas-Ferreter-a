import { api, readJson, routeId } from "@/core/http";
import { purchaseOrderActionSchema } from "@/schemas/commerce";
import { updatePurchaseOrder } from "@/services/purchase-orders.service";

export const dynamic = "force-dynamic";

export const PATCH = api(
  async (request, context, user) =>
    updatePurchaseOrder(await routeId(context), await readJson(request, purchaseOrderActionSchema), user!),
  { roles: ["admin", "almacenero"] },
);
