import { forbidden } from "@/core/errors";
import { api, queryNumber, queryValue, readJson } from "@/core/http";
import { returnSchema } from "@/schemas/commerce";
import { createReturn, listReturns } from "@/services/returns.service";

export const dynamic = "force-dynamic";

export const GET = api(async (request) =>
  listReturns({
    from: queryValue(request, "from"),
    to: queryValue(request, "to"),
    type: queryValue(request, "type") as "venta" | "compra" | undefined,
    limit: queryNumber(request, "limit"),
  }),
);

export const POST = api(async (request, _context, user) => {
  const input = await readJson(request, returnSchema);
  // Devolver dinero de una venta es de caja; devolver a un proveedor, de almacén.
  const allowed = input.type === "venta" ? ["admin", "vendedor"] : ["admin", "almacenero"];
  if (!allowed.includes(user!.role)) throw forbidden();
  return createReturn(input, user!);
});
