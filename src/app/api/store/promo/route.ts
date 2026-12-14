import { api, readJson } from "@/core/http";
import { clientIp, rateLimit } from "@/core/rate-limit";
import { promoCheckSchema } from "@/schemas/store";
import { findPromotion } from "@/services/store.service";

export const dynamic = "force-dynamic";

export const POST = api(
  async (request) => {
    rateLimit(`promo:${clientIp(request)}`, 20, 10 * 60 * 1000);
    // Tope para todos, para que no se puedan adivinar códigos cambiando de origen.
    rateLimit("promo:todos", 200, 10 * 60 * 1000);
    const input = await readJson(request, promoCheckSchema);
    return findPromotion(input.code, input.phone);
  },
  { public: true },
);
