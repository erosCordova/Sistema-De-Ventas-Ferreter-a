import { api, queryNumber } from "@/core/http";
import { latestMovements } from "@/services/kardex.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => latestMovements(queryNumber(request, "limit") ?? 30));
