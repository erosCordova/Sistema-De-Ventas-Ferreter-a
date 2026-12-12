import { api, readJson } from "@/core/http";
import { promotionSchema } from "@/schemas/store";
import { createPromotion, listPromotions } from "@/services/store.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => listPromotions(), { roles: ["admin"] });

export const POST = api(
  async (request) => createPromotion(await readJson(request, promotionSchema)),
  { roles: ["admin"] },
);
