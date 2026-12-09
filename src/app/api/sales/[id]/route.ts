import { api, routeId } from "@/core/http";
import { getSale } from "@/services/sales.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = api(async (_request, context) => getSale(await routeId(context as Context)));
