import { api } from "@/core/http";
import { listListings } from "@/services/store.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => listListings(), { roles: ["admin", "almacenero"] });
