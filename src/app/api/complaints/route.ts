import { api } from "@/core/http";
import { listComplaints } from "@/services/complaints.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => listComplaints(), { roles: ["admin", "vendedor"] });
