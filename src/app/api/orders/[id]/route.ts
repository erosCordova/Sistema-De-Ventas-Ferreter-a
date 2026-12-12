import { api, readJson, routeId } from "@/core/http";
import { forbidden } from "@/core/errors";
import { orderActionSchema } from "@/schemas/store";
import { actOnOrder } from "@/services/orders.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** El almacenero mueve mercadería; cobrar y cancelar es de ventas. */
const WAREHOUSE_ACTIONS = ["preparar", "despachar"];

export const PATCH = api(async (request, context, user) => {
  const id = await routeId(context as Context);
  const input = await readJson(request, orderActionSchema);
  if (user!.role === "almacenero" && !WAREHOUSE_ACTIONS.includes(input.action)) throw forbidden();
  await actOnOrder(id, input, user!);
});
