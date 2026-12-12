import { api, readJson, routeId } from "@/core/http";
import { listingSchema } from "@/schemas/store";
import { saveListing } from "@/services/store.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const PATCH = api(
  async (request, context) => {
    const id = await routeId(context as Context);
    await saveListing(id, await readJson(request, listingSchema));
  },
  { roles: ["admin", "almacenero"] },
);
