import { api, readJson } from "@/core/http";
import { userCreateSchema } from "@/schemas/user";
import { createUser, listUsers } from "@/services/auth.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => listUsers(), { roles: ["admin"] });

export const POST = api(
  async (request) => {
    const input = await readJson(request, userCreateSchema);
    return createUser(input);
  },
  { roles: ["admin"] },
);
