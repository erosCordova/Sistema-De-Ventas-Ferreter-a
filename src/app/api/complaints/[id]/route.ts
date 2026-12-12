import { api, readJson, routeId } from "@/core/http";
import { complaintReplySchema } from "@/schemas/store";
import { replyComplaint } from "@/services/complaints.service";

export const dynamic = "force-dynamic";

export const PATCH = api(
  async (request, context) => {
    const { response } = await readJson(request, complaintReplySchema);
    return replyComplaint(await routeId(context), response);
  },
  { roles: ["admin"] },
);
