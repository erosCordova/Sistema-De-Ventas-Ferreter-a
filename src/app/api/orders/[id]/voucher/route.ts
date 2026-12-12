import { api, routeId } from "@/core/http";
import { getVoucher } from "@/services/orders.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = api(async (_request, context) => getVoucher(await routeId(context as Context)), {
  roles: ["admin", "vendedor"],
});
