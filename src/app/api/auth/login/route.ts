import { api, readJson } from "@/core/http";
import { loginSchema } from "@/schemas/user";
import { login } from "@/services/auth.service";

export const dynamic = "force-dynamic";

export const POST = api(
  async (request) => {
    const input = await readJson(request, loginSchema);
    return login(input);
  },
  { public: true },
);
