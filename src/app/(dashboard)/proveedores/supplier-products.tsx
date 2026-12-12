"use client";

/** Marca de una vez los productos que ofrece un proveedor. */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useProducts, useSuppliers } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { searchProducts } from "@/core/product-search";
import type { Product, Supplier } from "@/lib/types";
import { Button, Input, Modal, Select, Spinner } from "@/components/ui";

export function SupplierProducts({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const products = useProducts({ includeInactive: true });
  return (
    <Modal open onClose={onClose} title={`Productos de ${supplier.name}`} description="En sus órdenes de compra solo aparecerán los que marques.">
      {products.data ? <Picker supplier={supplier} products={products.data.data} onClose={onClose} /> : <Spinner label="Cargando productos…" />}
    </Modal>
  );
}

function Picker({ supplier, products, onClose }: { supplier: Supplier; products: Product[]; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const suppliers = useSuppliers();
  const [chosen, setChosen] = useState(() => new Set(products.filter((item) => item.supplierId === supplier.id).map((item) => item.id)));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");

  const categories = [...new Set(products.map((item) => item.category))].sort((a, b) => a.localeCompare(b, "es"));
  const shown = searchProducts(category ? products.filter((item) => item.category === category) : products, query);

  function mark(items: Product[], value: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      for (const item of items) {
        if (value) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  }

  const save = useMutation({
    mutationFn: () => api.patch<{ count: number }>(`/api/suppliers/${supplier.id}/products`, { productIds: [...chosen] }),
    onSuccess: async (result) => {
      toast.success("Productos del proveedor guardados", `${result.count} en ${supplier.name}`);
      await queryClient.invalidateQueries();
      onClose();
    },
    onError: (error) => toast.error("No se pudo guardar", error.message),
  });

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="Buscar entre los productos" placeholder="Nombre, medida o código" value={query} onChange={(event) => setQuery(event.target.value)} />
        <Select aria-label="Categoría" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">Todas las categorías</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => mark(shown, true)} disabled={shown.length === 0}>
          Marcar los {shown.length} que se ven
        </Button>
        <Button size="sm" variant="ghost" onClick={() => mark(shown, false)} disabled={shown.length === 0}>
          Desmarcar los que se ven
        </Button>
      </div>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {shown.map((item) => {
          const other =
            item.supplierId !== null && item.supplierId !== supplier.id
              ? (suppliers.data?.find((entry) => entry.id === item.supplierId)?.name ?? "otro proveedor")
              : null;
          return (
            <li key={item.id}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-1.5 hover:bg-slate-50">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-acero-700" checked={chosen.has(item.id)} onChange={(event) => mark([item], event.target.checked)} />
                <span className="min-w-0 text-sm">
                  <span className="block font-medium text-slate-900">{item.name}</span>
                  <span className="block text-xs text-slate-500">
                    {item.sku}
                    {other ? `, ahora de ${other}` : ""}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
        {shown.length === 0 ? <li className="px-3 py-4 text-sm text-slate-500">Ningún producto coincide.</li> : null}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">{chosen.size} marcados</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            Guardar
          </Button>
        </div>
      </div>
    </div>
  );
}
