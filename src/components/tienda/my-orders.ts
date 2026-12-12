/** Pedidos hechos desde este equipo: permiten volver al seguimiento sin cuenta. */
import { useSyncExternalStore } from "react";

export type SavedOrder = { token: string; number: string };

const KEY = "tienda.pedidos";
const EMPTY: SavedOrder[] = [];
let cache: SavedOrder[] | null = null;

function read(): SavedOrder[] {
  if (cache) return cache;
  cache = [];
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(stored)) {
      cache = stored.filter(
        (item): item is SavedOrder => typeof item?.token === "string" && typeof item?.number === "string",
      );
    }
  } catch {
    // Sin almacenamiento disponible no hay historial.
  }
  return cache;
}

export function rememberOrder(order: SavedOrder) {
  cache = [{ token: order.token, number: order.number }, ...read().filter((item) => item.token !== order.token)].slice(0, 10);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Igual que arriba.
  }
}

export function useSavedOrders(): SavedOrder[] {
  return useSyncExternalStore(
    () => () => {},
    read,
    () => EMPTY,
  );
}
