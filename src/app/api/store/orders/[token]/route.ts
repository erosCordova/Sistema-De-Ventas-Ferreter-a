import { api } from "@/core/http";
import { getPublicOrder } from "@/services/orders.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string }> };

export const GET = api(
  async (_request, context) => getPublicOrder((await (context as Context).params).token),
  { public: true },
);
