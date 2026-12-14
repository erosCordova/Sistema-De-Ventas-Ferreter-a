import { api, readJson, routeId } from "@/core/http";
import { userUpdateSchema } from "@/schemas/user";
import { issueToken, updateUser } from "@/services/auth.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = api(
  async (request, context, user) => {
    const id = await routeId(context as Context);
    const input = await readJson(request, userUpdateSchema);
    const updated = await updateUser(id, input);
    // Cambiar la propia contraseña cierra las demás sesiones, no esta.
    if (input.password && id === user!.id) return { ...updated, token: await issueToken(id) };
    return updated;
  },
  { roles: ["admin"] },
);
