import { api } from "@/core/http";
import { getSessionUser } from "@/services/auth.service";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, _context, user) => {
  const current = await getSessionUser(user!.id);
  return { user: current };
});
