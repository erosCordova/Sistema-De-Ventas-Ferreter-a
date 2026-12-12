import { api } from "@/core/http";
import { getSettings } from "@/services/store.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => getSettings(), { public: true });
