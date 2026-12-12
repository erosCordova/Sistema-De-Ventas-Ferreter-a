"use client";

/**
 * Buscador de productos: se escribe el nombre, la medida o el código y se elige
 * con el ratón o con las flechas y Enter. Reemplaza a las listas desplegables.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { searchProducts } from "@/core/product-search";
import { priceWithIgv } from "@/core/store";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";
import { Badge, Input, cn } from "@/components/ui";

/** Filas que se dibujan a la vez; con más, conviene escribir otra palabra. */
const LIMIT = 50;

type Props = {
  id: string;
  label: string;
  products: Product[];
  onPick: (product: Product) => void;
  /** El producto elegido, cuando el buscador muestra una sola selección. */
  selected?: Product;
  /** Productos que ya están en la lista del formulario. */
  addedIds?: Set<number>;
  disabled?: boolean;
  placeholder?: string;
};

export function ProductSearch({
  id,
  label,
  products,
  onPick,
  selected,
  addedIds,
  disabled,
  placeholder = "Nombre, medida o código. Ej.: arandela 1/4",
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const categories = [...new Set(products.map((item) => item.category))].sort((a, b) => a.localeCompare(b, "es"));
  const matches = searchProducts(category ? products.filter((item) => item.category === category) : products, query);
  const visible = matches.slice(0, LIMIT);
  const current = Math.min(active, Math.max(visible.length - 1, 0));
  const selectedText = selected ? `${selected.name} (${selected.sku})` : "";

  useEffect(() => {
    if (open) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, current]);

  function show() {
    if (disabled || open) return;
    setActive(0);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setQuery("");
  }

  function pick(product: Product) {
    close();
    onPick(product);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(Math.max(0, Math.min(current + step, visible.length - 1)));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (visible[current]) pick(visible[current]);
    } else if (event.key === "Escape") {
      close();
    }
  }

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          id={id}
          className="pl-9"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && visible[current] ? `${listId}-${visible[current].id}` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={selectedText || placeholder}
          value={open ? query : selectedText}
          onFocus={(event) => event.target.select()}
          onClick={show}
          onBlur={close}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
        />
      </div>

      {open ? (
        // Sin preventDefault el campo perdería el foco antes de registrar el clic.
        <div
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
          onMouseDown={(event) => event.preventDefault()}
        >
          {categories.length > 1 ? (
            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 p-2">
              {["", ...categories].map((item) => (
                <button
                  key={item || "todas"}
                  type="button"
                  aria-pressed={category === item}
                  onClick={() => {
                    setCategory(item);
                    setActive(0);
                  }}
                  className={cn(
                    "min-h-9 rounded-md px-2.5 text-xs font-semibold",
                    category === item ? "bg-acero-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                  )}
                >
                  {item || "Todas"}
                </button>
              ))}
            </div>
          ) : null}
          <ul ref={listRef} id={listId} role="listbox" aria-label="Productos encontrados" className="max-h-72 overflow-y-auto">
            {visible.map((item, index) => (
              <li
                key={item.id}
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={index === current}
                onMouseMove={() => setActive(index)}
                onClick={() => pick(item)}
                className={cn("flex cursor-pointer items-center justify-between gap-3 px-3 py-2", index === current && "bg-acero-50")}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-900">{item.name}</span>
                  <span className="flex items-center gap-2 text-xs text-slate-500">
                    {item.sku}
                    {addedIds?.has(item.id) ? <Badge tone="info">Ya agregado</Badge> : null}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold text-slate-900">{money(priceWithIgv(item.net))}</span>
                  <span className={cn("block text-xs", item.stock > 0 ? "text-slate-500" : "text-rose-600")}>Stock: {item.stock}</span>
                </span>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="border-t border-slate-200 px-3 py-2 text-xs text-slate-500">
            {matches.length === 0
              ? "Ningún producto coincide. Prueba con otra palabra o con el código."
              : matches.length > LIMIT
                ? `Se muestran ${LIMIT} de ${matches.length}. Escribe más para afinar.`
                : matches.length === 1
                  ? "1 producto"
                  : `${matches.length} productos`}
          </p>
        </div>
      ) : null}
    </div>
  );
}
