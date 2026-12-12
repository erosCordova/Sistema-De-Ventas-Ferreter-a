import { api, readJson } from "@/core/http";
import { purchaseOrderSchema } from "@/schemas/commerce";
import { createPurchaseOrder, listPurchaseOrders } from "@/services/purchase-orders.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => listPurchaseOrders());

export const POST = api(
  async (request, _context, user) => createPurchaseOrder(await readJson(request, purchaseOrderSchema), user!),
  { roles: ["admin", "almacenero"] },
);
