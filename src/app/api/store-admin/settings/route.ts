import { api, readJson } from "@/core/http";
import { storeSettingsSchema } from "@/schemas/store";
import { getSettings, saveSettings } from "@/services/store.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => getSettings(), { roles: ["admin"] });

export const PATCH = api(
  async (request) => saveSettings(await readJson(request, storeSettingsSchema)),
  { roles: ["admin"] },
);
