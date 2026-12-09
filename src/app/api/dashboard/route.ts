import { api } from "@/core/http";
import { getDashboard } from "@/services/dashboard.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => getDashboard());
