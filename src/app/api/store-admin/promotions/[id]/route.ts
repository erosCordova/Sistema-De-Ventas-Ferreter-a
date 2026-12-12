import { api, readJson, routeId } from "@/core/http";
import { promotionUpdateSchema } from "@/schemas/store";
import { setPromotionActive } from "@/services/store.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = api(
  async (request, context) => {
    const id = await routeId(context as Context);
    const { active } = await readJson(request, promotionUpdateSchema);
    return setPromotionActive(id, active);
  },
  { roles: ["admin"] },
);
