import { api, queryValue, routeId } from "@/core/http";
import { getKardex } from "@/services/kardex.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ productId: string }> };

export const GET = api(async (request, context) => {
  const productId = await routeId(context as Context);
  return getKardex(productId, {
    from: queryValue(request, "from"),
    to: queryValue(request, "to"),
  });
});
