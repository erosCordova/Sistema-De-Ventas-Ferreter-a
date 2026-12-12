import { describe, expect, it } from "vitest";
import { normalizeSearch, searchProducts } from "@/core/product-search";

const PRODUCTS = [
  { sku: "ARL-014", name: 'Arandela plana liviana zincada 1/4"' },
  { sku: "ARL-018", name: 'Arandela plana liviana zincada 1/8"' },
  { sku: "PER-001", name: "Perno hexagonal milimétrico M-6" },
  { sku: "CHI-440", name: "Tornillo chipboard 4 x 40 mm" },
];

const skus = (query: string) => searchProducts(PRODUCTS, query).map((item) => item.sku);

describe("búsqueda de productos", () => {
  it("devuelve todo cuando no se escribe nada", () => {
    expect(skus("   ")).toHaveLength(PRODUCTS.length);
  });

  it("exige todas las palabras, en cualquier orden", () => {
    expect(skus("1/4 arandela")).toEqual(["ARL-014"]);
    expect(skus("arandela perno")).toEqual([]);
  });

  it("ignora tildes, comillas, plurales y los espacios de las medidas", () => {
    expect(skus("milimetrico pernos")).toEqual(["PER-001"]);
    expect(skus('1/8"')).toEqual(["ARL-018"]);
    expect(skus("4x40")).toEqual(["CHI-440"]);
    expect(skus("chipboard 4 x 40")).toEqual(["CHI-440"]);
  });

  it("encuentra por código y pone el exacto primero", () => {
    expect(skus("arl-018")).toEqual(["ARL-018"]);
    expect(skus("per")[0]).toBe("PER-001");
  });

  it("normaliza decimales con coma", () => {
    expect(normalizeSearch("Ø3,5 X 16")).toBe("ø3.5x16");
  });
});
