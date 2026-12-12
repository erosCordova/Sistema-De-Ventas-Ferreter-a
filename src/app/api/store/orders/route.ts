import { api, readJson } from "@/core/http";
import { AppError } from "@/core/errors";
import { clientIp, rateLimit } from "@/core/rate-limit";
import { orderCreateSchema } from "@/schemas/store";
import { createOrder } from "@/services/orders.service";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_200_000;

export const POST = api(
  async (request) => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
      throw new AppError(413, "El envío es demasiado grande. Sube una imagen más ligera.", "muy_grande");
    }
    rateLimit(`order:${clientIp(request)}`, 10, 10 * 60 * 1000);
    const input = await readJson(request, orderCreateSchema);
    return createOrder(input);
  },
  { public: true },
);
