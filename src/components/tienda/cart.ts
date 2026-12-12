"use client";

/** Carrito del cliente: vive en su navegador y sobrevive a recargas. */
import { useCallback, useSyncExternalStore } from "react";

export type Cart = Record<string, number>;

const KEY = "tienda.carrito";
const EMPTY: Cart = {};
const listeners = new Set<() => void>();
let cache: Cart | null = null;

function read(): Cart {
  if (cache) return cache;
  cache = {};
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    if (stored && typeof stored === "object") {
      for (const [id, quantity] of Object.entries(stored)) {
        if (Number.isInteger(quantity) && (quantity as number) > 0) cache[id] = quantity as number;
      }
    }
  } catch {
    // Sin almacenamiento disponible: el carrito dura mientras la página esté abierta.
  }
  return cache;
}

function write(next: Cart) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Igual que arriba.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCart() {
  const cart = useSyncExternalStore(subscribe, read, () => EMPTY);
  const setQuantity = useCallback((productId: number, quantity: number) => {
    const next = { ...read() };
    if (quantity > 0) next[productId] = quantity;
    else delete next[productId];
    write(next);
  }, []);
  const clear = useCallback(() => write({}), []);
  return { cart, setQuantity, clear };
}
