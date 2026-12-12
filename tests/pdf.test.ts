import { describe, expect, it } from "vitest";
import { buildPdf, toWinAnsi } from "@/core/pdf";
import { purchaseOrderPdf } from "@/lib/report-pdfs";

const read = (bytes: Uint8Array) => Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");

describe("reportes en PDF", () => {
  it("arma un archivo válido que sigue en otra hoja y escapa el texto", () => {
    const file = read(
      buildPdf({
        title: "Prueba",
        sections: [
          {
            kind: "table",
            columns: [{ header: "Cliente", width: 1 }, { header: "Total", width: 1, align: "right" }],
            rows: Array.from({ length: 120 }, (_, index) => [index === 0 ? "Ñandú (a) \\" : `Cliente ${index}`, "S/ 1.00"]),
          },
        ],
      }),
    );
    expect(file.startsWith("%PDF-1.4")).toBe(true);
    expect(file.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(file).toContain("\\(a\\) \\\\");
    const pages = Number(/\/Count (\d+)/.exec(file)![1]);
    expect(pages).toBeGreaterThan(1);
    expect(file).toContain(`(${toWinAnsi(`Página ${pages} de ${pages}`)})`);
    // Cada posición de la tabla de referencias apunta a su objeto.
    const offsets = [...file.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
    offsets.forEach((offset, index) => expect(file.slice(offset)).toMatch(new RegExp(`^${index + 1} 0 obj`)));
  });

  it("cambia lo que no existe en la letra del PDF", () => {
    expect(toWinAnsi("S/ 5 — “ok” 🔩\n")).toBe("S/ 5 \x97 \x93ok\x94 ? ");
  });

  it("muestra en la orden lo que llegó y lo que no", () => {
    const file = read(
      buildPdf(
        purchaseOrderPdf({
          id: 1,
          number: "OC-000001",
          supplierId: 1,
          supplierName: "Distribuidora",
          status: "recibida",
          total: 236,
          createdAt: "2026-12-12T15:00:00.000Z",
          receivedAt: null,
          items: [{ productId: 1, sku: "CEM-001", name: "Cemento", unit: "BOL", quantity: 10, receivedQuantity: 6, unitCost: 20 }],
        }),
      ),
    );
    expect(file).toContain("(Cemento)");
    expect(file).toContain("Cerrada con faltantes");
    expect(file).toContain("(No lleg\xf3)");
  });
});
