import { api } from "@/core/http";
import { getPublicReceipt } from "@/services/receipts.service";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ token: string }> };

export const GET = api(
  async (_request, context) => getPublicReceipt((await (context as Context).params).token),
  { public: true },
);
