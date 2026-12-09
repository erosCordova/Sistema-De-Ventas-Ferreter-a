import { api, readJson, routeId } from "@/core/http";
import { userUpdateSchema } from "@/schemas/user";
import { updateUser } from "@/services/auth.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = api(
  async (request, context) => {
    const id = await routeId(context as Context);
    const input = await readJson(request, userUpdateSchema);
    return updateUser(id, input);
  },
  { roles: ["admin"] },
);
