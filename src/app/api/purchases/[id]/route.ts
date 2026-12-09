import { api, routeId } from "@/core/http";
import { getPurchase } from "@/services/purchases.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = api(async (_request, context) => getPurchase(await routeId(context as Context)));
