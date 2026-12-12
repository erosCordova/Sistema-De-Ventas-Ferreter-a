/**
 * Listas de precios de FADINFER S.A.C. Todos los precios son en soles e
 * INCLUYEN IGV, tal como figuran en las listas.
 *
 * No se incluyen los espárragos marcados en rojo (7.1/2" a 11.1/2"), que aún
 * son "para fabricación", ni los stove bolts 1/4" x 3.1/2" y 4", cuyo precio
 * en la lista es menor que el de 3" y falta confirmarlo.
 */
export type CatalogUnit = "MILLAR" | "CIENTO" | "KG";

export type CatalogVariant = {
  sku: string;
  /** Medida o presentación que distingue a la variante. */
  label: string;
  price: number;
  /** Piezas de una caja o cajón y precio por unidad de venta al llevarlo. */
  boxPieces?: number;
  boxPrice?: number;
  /** Cantidad mínima de compra, en unidades de venta. */
  min?: number;
};

export type CatalogFamily = {
  key: string;
  title: string;
  category: string;
  unit: CatalogUnit;
  variants: CatalogVariant[];
};

const SCREWS = "Tornillos";
const BOLTS = "Pernos y espárragos";
const HARDWARE = "Tuercas, arandelas y remaches";
const ANCHORS = "Tarugos y anclajes";
const EYES = "Armellas";

/** Variante sin precio por caja. */
const v = (sku: string, label: string, price: number, min?: number): CatalogVariant => ({
  sku,
  label,
  price,
  ...(min ? { min } : {}),
});

/** Variante con precio por caja: [precio suelto, precio en caja, piezas por caja]. */
const b = (sku: string, label: string, price: number, boxPrice: number, boxPieces: number): CatalogVariant => ({
  sku,
  label,
  price,
  boxPrice,
  boxPieces,
});

/** Medida en pulgadas a un código corto: 1.1/2 -> 112, 3/4 -> 034, 2 -> 200. */
function code(inches: string): string {
  const [first, second] = inches.split(".");
  const whole = first.includes("/") ? "" : first;
  const fraction = first.includes("/") ? first : (second ?? "");
  if (!fraction) return `${whole}00`;
  const [top, bottom] = fraction.split("/");
  return `${whole || "0"}${top}${bottom}`;
}

const rods = (prefix: string, diameter: "3/16" | "1/4", rows: [string, number][]): CatalogVariant[] =>
  rows.map(([length, price]) => v(`${prefix}-${code(diameter)}-${code(length)}`, `${diameter}" x ${length}"`, price));

/* Espárragos zincados (lista del 05/11/2026). */
const STRAIGHT_316: [string, number][] = [["3", 57], ["3.1/2", 63], ["4", 68], ["4.1/2", 79], ["5", 88], ["5.1/2", 96], ["6", 110], ["6.1/2", 120], ["7", 130], ["8", 155], ["9", 175], ["10", 200], ["11", 220], ["12", 240]];
const STRAIGHT_14: [string, number][] = [["3", 104], ["3.1/2", 120], ["4", 136], ["4.1/2", 151], ["5", 175], ["5.1/2", 190], ["6", 205], ["6.1/2", 220], ["7", 239], ["8", 275], ["9", 305], ["10", 338], ["11", 376], ["12", 405]];
const J_316: [string, number][] = [["2", 63], ["2.1/2", 69], ["3", 72], ["3.1/2", 83], ["4", 92], ["4.1/2", 100], ["5", 117], ["5.1/2", 127], ["6", 137], ["6.1/2", 147], ["7", 163], ["8", 183], ["9", 208], ["10", 229], ["11", 250]];
const J_14: [string, number][] = [["2", 110], ["2.1/2", 126], ["3", 141], ["3.1/2", 156], ["4", 185], ["4.1/2", 195], ["5", 210], ["5.1/2", 228], ["6", 244], ["6.1/2", 260], ["7", 280], ["8", 310], ["9", 343], ["10", 381], ["11", 410]];
/* El bastón cuesta S/ 5.00 más que el jota en todas las medidas de la lista. */
const cane = (rows: [string, number][]): [string, number][] => rows.map(([length, price]) => [length, price + 5]);

/* Stove bolts: precio por diámetro (1/8, 5/32, 3/16, 1/4) para cada largo. */
const STOVE: [string, (number | null)[]][] = [
  ["1/4", [10.4, 14.4, 20, null]],
  ["3/8", [10.5, 14.4, 20.5, null]],
  ["1/2", [11.4, 15.4, 21.5, 40.5]],
  ["5/8", [13.5, 17.1, 23.9, 44]],
  ["3/4", [14.2, 19.4, 26.5, 52]],
  ["1", [17, 22.4, 32, 60]],
  ["1.1/4", [20.9, 27.1, 37, 67.5]],
  ["1.1/2", [22.9, 29.9, 42.9, 77.5]],
  ["2", [28.9, 39, 54.9, 100.5]],
  ["2.1/2", [null, null, 69, 117]],
  ["3", [null, null, null, 125]],
];
const STOVE_DIAMETERS = ["1/8", "5/32", "3/16", "1/4"];
const stove: CatalogVariant[] = [
  ...STOVE_DIAMETERS.flatMap((diameter, column) =>
    STOVE.flatMap(([length, prices]) => {
      const price = prices[column];
      return price === null ? [] : [v(`STB-${code(diameter)}-${code(length)}`, `${diameter}" x ${length}"`, price)];
    }),
  ),
  v("STB-0632-100", '6/32 x 1"', 21),
  v("STB-0632-112", '6/32 x 1.1/2"', 28.5),
  v("STB-0632-200", '6/32 x 2"', 35.8),
];

const EYE_SIZES: [string, number, number][] = [["3/8", 2.6, 23], ["1/2", 2.7, 25], ["5/8", 3.6, 33], ["3/4", 3.8, 35], ["1", 5, 46], ["1.1/4", 6.7, 63], ["1.1/2", 9.4, 90], ["2", 17, 165]];
/* Se vende por ciento (caja); diez cientos salen al precio del millar (bolsa). */
const eyes = (prefix: string): CatalogVariant[] =>
  EYE_SIZES.map(([size, hundred, thousand]) => b(`${prefix}-${code(size)}`, `${size}"`, hundred, Math.round(thousand * 10) / 100, 1000));

export const CATALOG: CatalogFamily[] = [
  {
    key: "chipboard",
    title: "Tornillo chipboard para madera tropicalizado",
    category: SCREWS,
    unit: "MILLAR",
    variants: [
      b("CHP-35-16", "Ø3.5 x 16 mm", 7.4, 6.9, 16000),
      b("CHP-40-20", "Ø4 x 20 mm", 10.2, 9.5, 12000),
      b("CHP-40-25", "Ø4 x 25 mm", 11.9, 11.1, 8000),
      b("CHP-40-30", "Ø4 x 30 mm", 13, 12, 8000),
      b("CHP-40-40", "Ø4 x 40 mm", 16.2, 15.1, 8000),
      b("CHP-40-50", "Ø4 x 50 mm", 19.6, 18.2, 6000),
      b("CHP-50-50", "Ø5 x 50 mm", 30.7, 28.5, 4000),
      v("CHP-60-80", "Ø6 x 80 mm", 65),
    ],
  },
  {
    key: "autorroscante",
    title: "Tornillo autorroscante cabeza pan zincado",
    category: SCREWS,
    unit: "MILLAR",
    variants: [
      b("ATR-06-038", '#6 x 3/8"', 8.3, 7.7, 24000),
      b("ATR-06-012", '#6 x 1/2"', 9.4, 8.8, 16000),
      b("ATR-06-058", '#6 x 5/8"', 9.9, 9.2, 16000),
      b("ATR-06-034", '#6 x 3/4"', 11.2, 10.4, 12000),
      b("ATR-06-100", '#6 x 1"', 12.5, 11.6, 10000),
      b("ATR-08-012", '#8 x 1/2"', 11.9, 11.1, 16000),
      b("ATR-08-034", '#8 x 3/4"', 14.6, 13.5, 8000),
      b("ATR-08-100", '#8 x 1"', 18.4, 17.1, 6000),
      b("ATR-10-012", '#10 x 1/2"', 15.3, 14.2, 8000),
      b("ATR-10-034", '#10 x 3/4"', 19.1, 17.8, 6000),
      b("ATR-10-100", '#10 x 1"', 22.9, 21.3, 6000),
      b("ATR-10-112", '#10 x 1.1/2"', 31.5, 29.2, 4000),
      b("ATR-10-200", '#10 x 2"', 40.3, 37.4, 3000),
    ],
  },
  {
    key: "autoperforante",
    title: "Tornillo autoperforante punta broca",
    category: SCREWS,
    unit: "MILLAR",
    variants: [
      b("APF-10-034", '#10 x 3/4"', 32, 29.7, 4000),
      b("APF-10-100", '#10 x 1"', 34.8, 32.3, 4000),
      b("APF-10-112", '#10 x 1.1/2"', 43, 40, 2000),
      b("APF-10-200", '#10 x 2"', 52.4, 48.7, 1000),
    ],
  },
  {
    key: "framing",
    title: "Tornillo framing cabeza pan Phillips",
    category: SCREWS,
    unit: "MILLAR",
    variants: [b("FRM-07-716", "7 x 7/16", 10, 9.3, 16000)],
  },
  {
    key: "drywall",
    title: "Tornillo drywall trompeta punta fina",
    category: SCREWS,
    unit: "MILLAR",
    variants: [b("DRY-06-100", '6 x 1"', 10.3, 9.5, 12000)],
  },
  {
    key: "stove-bolt",
    title: "Stove bolt cabeza redonda zincado",
    category: SCREWS,
    unit: "MILLAR",
    variants: stove,
  },
  {
    key: "perno-hexagonal",
    title: "Perno hexagonal UNC grado 2 zincado",
    category: BOLTS,
    unit: "MILLAR",
    variants: [
      b("PHX-14-012", '1/4" x 1/2"', 35, 33.5, 5000),
      b("PHX-14-034", '1/4" x 3/4"', 40, 38, 4000),
      b("PHX-14-100", '1/4" x 1"', 42.5, 41, 3200),
      b("PHX-14-112", '1/4" x 1.1/2"', 54, 52, 2600),
      b("PHX-14-200", '1/4" x 2"', 68, 66, 2000),
      b("PHX-516-058", '5/16" x 5/8"', 54, 52, 2500),
      b("PHX-516-100", '5/16" x 1"', 65, 63, 2000),
      b("PHX-516-112", '5/16" x 1.1/2"', 86, 83, 1500),
      b("PHX-516-200", '5/16" x 2"', 104, 100, 1250),
      b("PHX-38-100", '3/8" x 1"', 93, 90, 1350),
      b("PHX-38-112", '3/8" x 1.1/2"', 118, 115, 1050),
      b("PHX-38-200", '3/8" x 2"', 143.5, 139, 850),
      b("PHX-12-112", '1/2" x 1.1/2"', 225, 218, 540),
      b("PHX-12-200", '1/2" x 2"', 272, 264, 445),
    ],
  },
  {
    key: "perno-coche",
    title: "Perno cabeza coche UNC",
    category: BOLTS,
    unit: "MILLAR",
    variants: [
      b("PCH-14-100", '1/4" x 1"', 43.2, 40.1, 2500),
      b("PCH-14-112", '1/4" x 1.1/2"', 54.6, 50.7, 2000),
      b("PCH-14-200", '1/4" x 2"', 66.6, 61.8, 1500),
      b("PCH-14-300", '1/4" x 3"', 92.5, 85.9, 1100),
      v("PCH-14-314", '1/4" x 3.1/4"', 95),
      b("PCH-14-312", '1/4" x 3.1/2"', 106.5, 98.9, 1000),
    ],
  },
  {
    key: "tirafon",
    title: "Tirafón hexagonal zincado",
    category: BOLTS,
    unit: "MILLAR",
    variants: [
      b("TIR-14-100", '1/4" x 1"', 31.9, 29.6, 3500),
      b("TIR-14-112", '1/4" x 1.1/2"', 42.6, 39.6, 2500),
      b("TIR-14-200", '1/4" x 2"', 52.6, 48.8, 2000),
    ],
  },
  {
    key: "perno-anclaje",
    title: "Perno de anclaje con tope tropicalizado",
    category: BOLTS,
    unit: "MILLAR",
    variants: [b("PAN-14-70", '1/4" x 70 mm', 70, 65, 2000)],
  },
  {
    key: "esparrago-recto",
    title: "Espárrago recto zincado",
    category: BOLTS,
    unit: "MILLAR",
    variants: [...rods("ESR", "3/16", STRAIGHT_316), ...rods("ESR", "1/4", STRAIGHT_14)],
  },
  {
    key: "esparrago-jota",
    title: "Espárrago jota zincado",
    category: BOLTS,
    unit: "MILLAR",
    variants: [...rods("ESJ", "3/16", J_316), ...rods("ESJ", "1/4", J_14)],
  },
  {
    key: "esparrago-baston",
    title: "Espárrago bastón zincado",
    category: BOLTS,
    unit: "MILLAR",
    variants: [...rods("ESB", "3/16", cane(J_316)), ...rods("ESB", "1/4", cane(J_14))],
  },
  {
    key: "tuerca",
    title: "Tuerca hexagonal UNC zincada",
    category: HARDWARE,
    unit: "MILLAR",
    variants: [
      b("TUE-018", '1/8"', 5, 4, 73500),
      // La lista de stove bolts (noviembre) es la más reciente: S/ 7.00.
      b("TUE-532", '5/32"', 7, 6, 38500),
      b("TUE-316", '3/16"', 9, 8, 22000),
      b("TUE-014", '1/4"', 16.5, 15, 10000),
      b("TUE-516", '5/16"', 24, 22, 5000),
      b("TUE-038", '3/8"', 36.5, 35, 3750),
      b("TUE-012", '1/2"', 83, 80, 1500),
    ],
  },
  {
    key: "arandela-liviana",
    title: "Arandela plana liviana zincada",
    category: HARDWARE,
    unit: "KG",
    variants: [v("ARL-018", '1/8"', 9), v("ARL-532", '5/32"', 9), v("ARL-316", '3/16"', 8.5), v("ARL-014", '1/4"', 8.5)],
  },
  {
    key: "arandela-pesada",
    title: "Arandela plana pesada zincada",
    category: HARDWARE,
    unit: "KG",
    variants: ["1/4", "5/16", "3/8", "1/2", "5/8", "3/4", "1"].map((size) => v(`ARP-${code(size)}`, `${size}"`, 6.5)),
  },
  {
    key: "arandela-milimetrica",
    title: "Arandela plana tropicalizada milimétrica",
    category: HARDWARE,
    unit: "KG",
    variants: [v("ARM-M5", "M-5", 10.5, 20), v("ARM-M6", "M-6", 9, 20), v("ARM-M8-M30", "M-8 a M-30", 8.5, 20)],
  },
  {
    key: "remache",
    title: "Remache de fierro cabeza plana",
    category: HARDWARE,
    unit: "KG",
    variants: [
      v("REM-018", '1/8"', 7, 100),
      v("REM-532", '5/32"', 7, 100),
      v("REM-316", '3/16"', 6.5, 100),
      v("REM-014", '1/4"', 6.5, 100),
      v("REM-516", '5/16"', 7.5, 100),
    ],
  },
  {
    key: "tarugo-pvc",
    title: "Tarugo de plástico PVC",
    category: ANCHORS,
    unit: "MILLAR",
    variants: [
      v("TPV-316", 'Rojo 3/16"', 8),
      v("TPV-014", 'Verde 1/4"', 10),
      v("TPV-516", 'Azul 5/16"', 14),
      v("TPV-038", 'Naranja 3/8"', 19),
      v("TPV-012", 'Gris 1/2"', 37),
      v("TPV-058", 'Negro 5/8"', 140),
    ],
  },
  {
    key: "tarugo-fisher",
    title: "Tarugo tipo Fisher gris",
    category: ANCHORS,
    unit: "MILLAR",
    variants: [v("TFS-06", "#6", 21), v("TFS-08", "#8", 31), v("TFS-10", "#10", 35), v("TFS-12", "#12", 42)],
  },
  {
    key: "tarugo-conico",
    title: "Tarugo cónico blanco",
    category: ANCHORS,
    unit: "KG",
    variants: [v("TCB-KG", "en bolsa", 16)],
  },
  {
    key: "tarugo-drywall",
    title: "Tarugo para drywall blanco",
    category: ANCHORS,
    unit: "MILLAR",
    variants: [v("TDB-MLL", "en bolsa", 50)],
  },
  {
    key: "capucha-uv",
    title: "Capucha de PVC con protección UV",
    category: ANCHORS,
    unit: "MILLAR",
    variants: [v("CAP-UV", "estándar", 24)],
  },
  {
    key: "capucha-anclaje",
    title: "Capucha blanca para perno de anclaje",
    category: ANCHORS,
    unit: "MILLAR",
    variants: [v("CAP-ANC", "estándar", 44)],
  },
  { key: "armella-cerrada", title: "Armella cerrada zincada", category: EYES, unit: "CIENTO", variants: eyes("ARC") },
  { key: "armella-abierta", title: "Armella abierta zincada", category: EYES, unit: "CIENTO", variants: eyes("ARA") },
  {
    key: "armella-pesada",
    title: "Armella pesada con perno zincada",
    category: EYES,
    unit: "MILLAR",
    variants: (
      [["1", 140], ["1.1/2", 155], ["2", 170], ["2.1/2", 380], ["3", 400], ["3.1/2", 500], ["4", 550]] as [string, number][]
    ).map(([length, price]) => v(`ABP-014-${code(length)}`, `1/4" x ${length}"`, price)),
  },
];

/** Nombre completo del producto, tal como aparece en caja y comprobantes. */
export function productName(family: CatalogFamily, variant: CatalogVariant): string {
  return variant.label === "estándar" ? family.title : `${family.title} ${variant.label}`;
}

/** Unidades de venta desde las que rige el precio por caja (mínimo 2), o null si no lo hay. */
export function boxQuantity(unit: CatalogUnit, variant: CatalogVariant): number | null {
  if (!variant.boxPieces || variant.boxPrice === undefined || variant.boxPrice >= variant.price) return null;
  const perUnit = unit === "CIENTO" ? 100 : 1000;
  return Math.max(2, Math.ceil(variant.boxPieces / perUnit));
}
