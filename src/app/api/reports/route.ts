import { api, queryValue } from "@/core/http";
import { getReport } from "@/services/reports.service";

export const dynamic = "force-dynamic";

export const GET = api(
  async (request) => getReport(queryValue(request, "from"), queryValue(request, "to")),
  { roles: ["admin"] },
);
