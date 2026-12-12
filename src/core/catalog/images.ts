/**
 * Fotos del catálogo: son las de las listas del proveedor y se sirven como
 * archivos estáticos (public/catalogo). La base de datos no guarda imágenes.
 */
import { CATALOG } from "./fadinfer";

/** Variantes con foto propia: los tarugos se distinguen por color. */
const VARIANT_IMAGES: Record<string, string> = {
  "TPV-316": "tarugo-rojo",
  "TPV-014": "tarugo-verde",
  "TPV-516": "tarugo-azul",
  "TPV-038": "tarugo-naranja",
  "TPV-012": "tarugo-gris",
  "TPV-058": "tarugo-negro",
};

const KEY_BY_TITLE = new Map(CATALOG.map((family) => [family.title, family.key]));

export function catalogImage(family: string | null, sku: string): string | null {
  const key = family ? KEY_BY_TITLE.get(family) : undefined;
  return key ? `/catalogo/${VARIANT_IMAGES[sku] ?? key}.jpg` : null;
}
