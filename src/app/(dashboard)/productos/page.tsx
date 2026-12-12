"use client";

import { useState } from "react";
import Link from "next/link";
import { Boxes, PackagePlus, Pencil, Search, SlidersHorizontal } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useAdjustStock, useCreateProduct, useProducts, useSuppliers, useUpdateProduct } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { integer, money, percent } from "@/lib/format";
import { productSchema } from "@/schemas/product";
import type { Product } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  cn,
} from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { inventoryPdf } from "@/lib/report-pdfs";

type FormState = {
  sku: string;
  name: string;
  category: string;
  unit: string;
  price: string;
  minStock: string;
  active: boolean;
  supplierId: string;
};

const EMPTY_FORM: FormState = {
  sku: "",
  name: "",
  category: "General",
  unit: "UND",
  price: "",
  minStock: "0",
  active: true,
  supplierId: "",
};

export default function ProductosPage() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can("admin", "almacenero");

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowStock, setLowStock] = useState(false);

  const productsQuery = useProducts({
    search: search || undefined,
    category: category || undefined,
    lowStock: lowStock || undefined,
    includeInactive: canManage || undefined,
  });

  const suppliers = useSuppliers();
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct();
  const adjustStock = useAdjustStock();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [adjustQuantity, setAdjustQuantity] = useState("1");
  const [adjustReason, setAdjustReason] = useState("");

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      sku: product.sku,
      name: product.name,
      category: product.category,
      unit: product.unit,
      price: String(product.price),
      minStock: String(product.minStock),
      active: product.active,
      supplierId: product.supplierId ? String(product.supplierId) : "",
    });
    setErrors({});
    setFormOpen(true);
  }

  async function submitForm(event: React.FormEvent) {
    event.preventDefault();
    const parsed = productSchema.safeParse({
      sku: form.sku,
      name: form.name,
      category: form.category,
      unit: form.unit,
      price: form.price,
      minStock: form.minStock,
      active: form.active,
      supplierId: form.supplierId ? Number(form.supplierId) : null,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === "string" && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    try {
      if (editing) {
        await updateProduct.mutateAsync({ id: editing.id, body: parsed.data });
        toast.success("Producto actualizado", parsed.data.name);
      } else {
        await createProduct.mutateAsync(parsed.data);
        toast.success("Producto creado", `${parsed.data.sku} · ${parsed.data.name}`);
      }
      setFormOpen(false);
    } catch (error) {
      toast.error("No se pudo guardar", error instanceof Error ? error.message : undefined);
    }
  }

  async function submitAdjust(event: React.FormEvent) {
    event.preventDefault();
    if (!adjusting) return;
    const quantity = Number(adjustQuantity);
    if (!Number.isInteger(quantity) || quantity === 0) {
      toast.error("Cantidad inválida", "Usa un entero distinto de cero (negativo para salidas).");
      return;
    }
    if (adjustReason.trim().length < 4) {
      toast.error("Indica el motivo", "El Kardex registrará este motivo.");
      return;
    }
    try {
      await adjustStock.mutateAsync({ id: adjusting.id, body: { quantity, reason: adjustReason.trim() } });
      toast.success("Ajuste registrado", `${adjusting.name}: ${quantity > 0 ? "+" : ""}${quantity}`);
      setAdjusting(null);
      setAdjustQuantity("1");
      setAdjustReason("");
    } catch (error) {
      toast.error("No se pudo ajustar", error instanceof Error ? error.message : undefined);
    }
  }

  const products = productsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Productos"
        description="Catálogo, precios de venta, stock mínimo y costo promedio ponderado."
        actions={
          <>
            <PdfButton
              size="sm"
              filename="inventario.pdf"
              disabled={products.length === 0}
              build={() =>
                inventoryPdf(
                  products,
                  [category ? `Categoría: ${category}` : "", search ? `Búsqueda: ${search}` : "", lowStock ? "Solo por reponer" : ""].filter(Boolean),
                )
              }
            />
            {canManage ? (
              <Button onClick={openCreate} size="sm">
                <PackagePlus className="h-3.5 w-3.5" />
                Nuevo producto
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <CardHeader
          title="Catálogo"
          description={`${products.length} producto(s)`}
          icon={<Boxes className="h-4 w-4" />}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="SKU o nombre"
                  className="h-9 w-[190px] pl-9"
                />
              </div>
              <Select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="h-9 w-[180px]"
              >
                <option value="">Todas</option>
                {(productsQuery.data?.categories ?? []).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => setLowStock((value) => !value)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition",
                  lowStock
                    ? "border-amber-300 bg-amber-50 text-amber-700"
                    : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50",
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Stock mínimo
              </button>
            </div>
          }
        />
        <CardBody className="px-0 py-0">
          {productsQuery.isLoading ? (
            <Spinner label="Cargando catálogo…" />
          ) : products.length === 0 ? (
            <EmptyState
              icon={<Boxes className="h-5 w-5" />}
              title="Sin productos"
              description="Crea tu primer producto para empezar a vender."
              action={canManage ? <Button size="sm" onClick={openCreate}>Nuevo producto</Button> : undefined}
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Producto</TH>
                  <TH>Categoría</TH>
                  <TH className="text-right">Stock</TH>
                  <TH className="text-right">Costo</TH>
                  <TH className="text-right">Precio</TH>
                  <TH className="text-right">Margen</TH>
                  <TH className="text-right">Valor</TH>
                  <TH className="text-right">Acciones</TH>
                </TR>
              </THead>
              <TBody>
                {products.map((product) => (
                  <TR key={product.id}>
                    <TD>
                      <p className="text-xs font-medium text-slate-800">{product.name}</p>
                      <p className="text-xs text-slate-400">
                        {product.sku} · {product.unit}
                        {product.active ? "" : " · inactivo"}
                      </p>
                      {product.supplierId ? (
                        <p className="text-xs text-slate-500">
                          Proveedor: {suppliers.data?.find((item) => item.id === product.supplierId)?.name ?? "inactivo"}
                        </p>
                      ) : null}
                    </TD>
                    <TD className="text-xs text-slate-600">{product.category}</TD>
                    <TD className="text-right">
                      <Badge
                        tone={
                          product.stock === 0
                            ? "danger"
                            : product.lowStock
                              ? "warning"
                              : "success"
                        }
                      >
                        {integer(product.stock)}
                      </Badge>
                      <p className="mt-0.5 text-xs text-slate-400">mín. {product.minStock}</p>
                    </TD>
                    <TD className="text-right text-xs text-slate-600">{money(product.cost)}</TD>
                    <TD className="text-right text-xs font-medium text-slate-900">{money(product.price)}</TD>
                    <TD className="text-right text-xs text-slate-600">{percent(product.margin)}</TD>
                    <TD className="text-right text-xs text-slate-600">{money(product.stockValue)}</TD>
                    <TD>
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/kardex?product=${product.id}`}
                          className="rounded-md px-2 py-1 text-xs font-medium text-acero-700 hover:bg-acero-50"
                        >
                          Kardex
                        </Link>
                        {canManage ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setAdjusting(product);
                                setAdjustQuantity("1");
                                setAdjustReason("");
                              }}
                              className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Ajustar
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(product)}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                              aria-label="Editar"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Editar ${editing.name}` : "Nuevo producto"}
        description="Los precios se registran sin IGV; el sistema agrega el 18 % al vender."
      >
        <form onSubmit={submitForm} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="SKU" error={errors.sku}>
              <Input
                value={form.sku}
                onChange={(event) => setForm({ ...form, sku: event.target.value.toUpperCase() })}
                placeholder="HER-006"
              />
            </Field>
            <Field label="Unidad" hint="UND, CAJA, MT…">
              <Input
                value={form.unit}
                onChange={(event) => setForm({ ...form, unit: event.target.value.toUpperCase() })}
              />
            </Field>
            <Field label="Nombre" className="sm:col-span-2" error={errors.name}>
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Taladro percutor 850W"
              />
            </Field>
            <Field label="Categoría" error={errors.category}>
              <Input
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
                list="categorias"
              />
              <datalist id="categorias">
                {(productsQuery.data?.categories ?? []).map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </Field>
            <Field label="Proveedor" className="sm:col-span-2" hint="Sus órdenes de compra mostrarán este producto">
              <Select value={form.supplierId} onChange={(event) => setForm({ ...form, supplierId: event.target.value })}>
                <option value="">Sin proveedor</option>
                {form.supplierId && !suppliers.data?.some((item) => String(item.id) === form.supplierId) ? (
                  <option value={form.supplierId}>Proveedor inactivo</option>
                ) : null}
                {(suppliers.data ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Stock mínimo" error={errors.minStock}>
              <Input
                type="number"
                min={0}
                value={form.minStock}
                onChange={(event) => setForm({ ...form, minStock: event.target.value })}
              />
            </Field>
            <Field label="Precio de venta (sin IGV)" error={errors.price}>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={form.price}
                onChange={(event) => setForm({ ...form, price: event.target.value })}
                placeholder="289.00"
              />
            </Field>
            <Field label="Estado">
              <Select
                value={form.active ? "activo" : "inactivo"}
                onChange={(event) => setForm({ ...form, active: event.target.value === "activo" })}
              >
                <option value="activo">Activo</option>
                <option value="inactivo">Inactivo</option>
              </Select>
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createProduct.isPending || updateProduct.isPending}>
              {editing ? "Guardar cambios" : "Crear producto"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        title={`Ajustar stock · ${adjusting?.name ?? ""}`}
        description="Usa valores negativos para registrar salidas. Todo ajuste queda en el Kardex."
        size="sm"
      >
        <form onSubmit={submitAdjust} className="space-y-3">
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Stock actual: <span className="font-semibold text-slate-900">{adjusting?.stock}</span>{" "}
            {adjusting?.unit}
          </div>
          <Field label="Cantidad" hint="ej. 5 o -2">
            <Input
              type="number"
              value={adjustQuantity}
              onChange={(event) => setAdjustQuantity(event.target.value)}
            />
          </Field>
          <Field label="Motivo">
            <Input
              value={adjustReason}
              onChange={(event) => setAdjustReason(event.target.value)}
              placeholder="Producto dañado, conteo físico…"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setAdjusting(null)}>
              Cancelar
            </Button>
            <Button type="submit" loading={adjustStock.isPending}>
              Registrar ajuste
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
