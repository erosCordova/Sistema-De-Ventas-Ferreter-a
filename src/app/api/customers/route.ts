import { api } from "@/core/http";
import { listCustomers } from "@/services/customers.service";

export const dynamic = "force-dynamic";

export const GET = api(async () => listCustomers(), { roles: ["admin", "vendedor"] });
