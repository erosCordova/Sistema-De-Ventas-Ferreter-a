import { api, queryValue } from "@/core/http";
import { ORDER_STATUSES, type OrderStatus } from "@/core/store";
import { listOrders } from "@/services/orders.service";

export const dynamic = "force-dynamic";

/** `?status=nuevo,confirmado` filtra por uno o varios estados. */
export const GET = api(async (request) => {
  const statuses = queryValue(request, "status")
    ?.split(",")
    .filter((value): value is OrderStatus => (ORDER_STATUSES as readonly string[]).includes(value));
  return listOrders(statuses);
});
