import { api, readJson } from "@/core/http";
import { clientIp, rateLimit } from "@/core/rate-limit";
import { complaintSchema } from "@/schemas/store";
import { createComplaint } from "@/services/complaints.service";

export const dynamic = "force-dynamic";

export const POST = api(
  async (request) => {
    rateLimit(`complaint:${clientIp(request)}`, 5, 60 * 60 * 1000);
    // La dirección de origen se puede falsificar: hay además un tope para todos.
    rateLimit("complaint:todos", 30, 60 * 60 * 1000);
    return createComplaint(await readJson(request, complaintSchema));
  },
  { public: true },
);
