import { api, readJson } from "@/core/http";
import { catalogImportSchema } from "@/schemas/store";
import { catalogStatus, importCatalog } from "@/services/catalog-import.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => catalogStatus(), { roles: ["admin"] });

export const POST = api(
  async (request, _context, user) => importCatalog(await readJson(request, catalogImportSchema), user!),
  { roles: ["admin"] },
);
