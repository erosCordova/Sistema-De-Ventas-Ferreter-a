import { api } from "@/core/http";
import { getComplaintByToken } from "@/services/complaints.service";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, context) => getComplaintByToken((await context.params).token), {
  public: true,
});
