import { api } from "@/core/http";
import { getCatalogue } from "@/services/store.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => getCatalogue(), { public: true });
