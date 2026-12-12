/**
 * Precios de lista con IGV incluido y precio por caja. Las reglas son puras:
 * las usan el servidor, la tienda y la caja para cobrar lo mismo.
 */
import { IGV_RATE, round2, round6, toNumber } from "./money";

export type UnitPrice = {
  /** Precio sin IGV por unidad de venta. */
  net: number;
  /** Desde cuántas unidades rige el precio por caja. */
  boxQuantity: number | null;
  boxNet: number | null;
};

export type ListPriceRecord = {
  grossPrice: string | number | null;
  boxQuantity: number | null;
  boxGrossPrice: string | number | null;
};

export function netFromGross(gross: number): number {
  return round6(gross / (1 + IGV_RATE));
}

/**
 * El producto guarda su precio sin IGV con 2 decimales y la ficha, el precio
 * exacto de la lista. La lista rige mientras nadie cambie el precio del
 * producto; si el administrador lo cambia, manda el suyo (sin precio por caja).
 */
export function resolveUnitPrice(storedNet: number, listing?: ListPriceRecord | null): UnitPrice {
  const manual: UnitPrice = { net: storedNet, boxQuantity: null, boxNet: null };
  if (!listing || listing.grossPrice === null) return manual;
  const net = netFromGross(toNumber(listing.grossPrice));
  if (round2(net) !== round2(storedNet)) return manual;
  const hasBox = listing.boxQuantity !== null && listing.boxGrossPrice !== null;
  return {
    net,
    boxQuantity: hasBox ? listing.boxQuantity : null,
    boxNet: hasBox ? netFromGross(toNumber(listing.boxGrossPrice)) : null,
  };
}

/** Precio sin IGV que corresponde a la cantidad pedida. */
export function netAt(price: UnitPrice, quantity: number): number {
  return price.boxQuantity !== null && price.boxNet !== null && quantity >= price.boxQuantity
    ? price.boxNet
    : price.net;
}
