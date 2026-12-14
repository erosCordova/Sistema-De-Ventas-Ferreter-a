import { api, readJson } from "@/core/http";
import { clientIp, rateLimit } from "@/core/rate-limit";
import { orderCreateSchema } from "@/schemas/store";
import { createOrder } from "@/services/orders.service";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_200_000;

export const POST = api(
  async (request) => {
    rateLimit(`order:${clientIp(request)}`, 10, 10 * 60 * 1000);
    const input = await readJson(request, orderCreateSchema, MAX_BODY_BYTES);
    return createOrder(input);
  },
  { public: true },
);
