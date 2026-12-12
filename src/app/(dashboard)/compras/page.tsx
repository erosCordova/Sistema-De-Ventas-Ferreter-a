"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useProducts, usePurchases, useSuppliers } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { ProductSearch } from "@/components/product-search";
import { daysAgoInput, date, dateTime, money, METHOD_LABELS, todayInput } from "@/lib/format";
import type { PaymentMethod, Product, Purchase } from "@/lib/types";
import type { PurchaseOrder } from "@/lib/store-types";
import { computeTotals } from "@/core/money";
import { priceWithIgv } from "@/core/store";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
  Tabs,
  cn,
} from "@/components/ui";

type Line = { productId: number; quantity: number; unitCost: number };

const newLine = (product: Product, quantity = 1): Line => ({ productId: product.id, quantity, unitCost: product.cost });

export default function ComprasPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Compras />
    </Suspense>
  );
}

function Compras() {
  const reorder = useSearchParams().get("reponer");
  const [tab, setTab] = useState<"inventario" | "recibidas">("inventario");
  const products = useProducts({});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[2rem] font-bold leading-tight">Inventario y compras</h1>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "inventario", label: "Inventario y órdenes" },
            { value: "recibidas", label: "Compras recibidas" },
          ]}
        />
      </div>
      {tab === "recibidas" ? (
        <History />
      ) : products.data ? (
        <>
          <div className="grid items-start gap-4 min-[1360px]:grid-cols-[1.35fr_1fr]">
            <Inventory products={products.data.data} />
            <NewOrder key={reorder ?? "nueva"} products={products.data.data} reorder={reorder} />
          </div>
          <Orders />
        </>
      ) : (
        <Spinner label="Cargando el inventario…" />
      )}
    </div>
  );
}

function Inventory({ products }: { products: Product[] }) {
  const [search, setSearch] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const term = search.trim().toLowerCase();
  const rows = products.filter(
    (item) => (!onlyLow || item.lowStock) && (!term || item.name.toLowerCase().includes(term) || item.sku.toLowerCase().includes(term)),
  );

  return (
    <Card className="min-w-0">
      <CardHeader
        title="Inventario"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-acero-700" checked={onlyLow} onChange={(event) => setOnlyLow(event.target.checked)} />
              Solo por reponer
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por nombre o código" className="w-64 pl-9" />
            </div>
          </div>
        }
      />
      <div className="max-h-[34rem] overflow-auto">
        <Table>
          <THead>
            <TR>
              <TH>Código</TH>
              <TH>Producto</TH>
              <TH className="text-right">Stock</TH>
              <TH className="text-right">Mínimo</TH>
              <TH>Estado</TH>
              <TH className="text-right">Venta</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((item) => (
              <TR key={item.id}>
                <TD className="whitespace-nowrap text-sm text-slate-500">{item.sku}</TD>
                <TD className="font-medium">{item.name}</TD>
                <TD className={cn("text-right font-semibold", item.lowStock && "text-rose-600")}>{item.stock}</TD>
                <TD className="text-right text-slate-500">{item.minStock}</TD>
                <TD>
                  <Badge tone={item.lowStock ? "danger" : "success"}>{item.lowStock ? "Reponer" : "Bien"}</Badge>
                </TD>
                <TD className="whitespace-nowrap text-right">{money(priceWithIgv(item.net))}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {rows.length === 0 ? <EmptyState title="Sin resultados" /> : null}
      </div>
    </Card>
  );
}

/** Líneas sugeridas al llegar desde «Por reponer»: hasta el doble del mínimo. */
function suggestedLines(products: Product[], reorder: string | null): Line[] {
  const ids = new Set((reorder ?? "").split(",").map(Number));
  return products
    .filter((item) => ids.has(item.id))
    .map((item) => newLine(item, Math.max(1, item.minStock * 2 - item.stock)));
}

function NewOrder({ products, reorder }: { products: Product[]; reorder: string | null }) {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const suppliers = useSuppliers();
  const [lines, setLines] = useState<Line[]>(() => suggestedLines(products, reorder));
  // Si lo que falta es de un solo proveedor, ya viene elegido.
  const [supplierId, setSupplierId] = useState<number | "">(() => {
    const ids = new Set(suggestedLines(products, reorder).map((line) => products.find((item) => item.id === line.productId)?.supplierId));
    const [only] = ids;
    return ids.size === 1 && only ? only : "";
  });
  const [removed, setRemoved] = useState(0);
  const [receiving, setReceiving] = useState<number | null>(null);
  const canBuy = can("admin", "almacenero");

  const offered = supplierId ? products.filter((item) => item.supplierId === supplierId) : [];

  /** Al cambiar de proveedor salen de la orden los productos que no ofrece. */
  function chooseSupplier(next: number | "") {
    setSupplierId(next);
    if (!next) return setRemoved(0);
    const kept = lines.filter((line) => products.find((item) => item.id === line.productId)?.supplierId === next);
    setRemoved(lines.length - kept.length);
    setLines(kept);
  }

  const items = lines
    .filter((line) => line.quantity > 0)
    .map((line) => ({ productId: line.productId, quantity: line.quantity, unitCost: line.unitCost }));
  const totals = computeTotals(items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0));
  const ready = Boolean(supplierId) && items.length > 0;

  function updateLine(productId: number, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.productId === productId ? { ...line, ...patch } : line)));
  }

  /** Agrega el producto (una sola vez) y deja el cursor en su cantidad. */
  function addProduct(product: Product) {
    setRemoved(0);
    setLines((current) => (current.some((line) => line.productId === product.id) ? current : [...current, newLine(product)]));
    requestAnimationFrame(() => {
      const field = document.getElementById(`cantidad-${product.id}`);
      if (field instanceof HTMLInputElement) {
        field.focus();
        field.select();
      }
    });
  }

  const save = useMutation({
    mutationFn: () => api.post<{ id: number; number: string }>("/api/purchase-orders", { supplierId, items }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      setLines([]);
    },
    onError: (error) => toast.error("No se pudo guardar la orden", error.message),
  });

  async function saveOrder(receive: boolean) {
    try {
      const order = await save.mutateAsync();
      if (receive) setReceiving(order.id);
      else toast.success(`Orden ${order.number} guardada`, "Recíbela cuando llegue la mercadería.");
    } catch {
      // El aviso ya se mostró.
    }
  }

  return (
    <Card>
      <CardHeader title="Nueva orden de compra" />
      <div className="space-y-4 p-5">
        <Field label="Proveedor">
          <Select value={supplierId} onChange={(event) => chooseSupplier(event.target.value ? Number(event.target.value) : "")} disabled={!canBuy}>
            <option value="">Selecciona un proveedor</option>
            {(suppliers.data ?? [])
              .filter((supplier) => supplier.active)
              .map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
          </Select>
        </Field>

        <ProductSearch
          id="buscar-producto"
          label="Agregar producto"
          products={offered}
          addedIds={new Set(lines.map((line) => line.productId))}
          disabled={!canBuy || offered.length === 0}
          placeholder={supplierId ? undefined : "Primero elige un proveedor"}
          onPick={addProduct}
        />

        {supplierId && offered.length === 0 ? (
          <p className="rounded-lg bg-huincha-100 p-3 text-sm text-amber-900">
            Este proveedor todavía no tiene productos.{" "}
            <Link href="/proveedores" className="font-semibold underline">
              Asígnalos en Proveedores
            </Link>
            .
          </p>
        ) : null}
        {removed > 0 ? (
          <p role="status" className="text-sm text-amber-900">
            Se quitaron de la orden {removed === 1 ? "1 producto" : `${removed} productos`} que este proveedor no ofrece.
          </p>
        ) : null}

        {lines.length === 0 ? (
          <p className="rounded-lg border-[1.5px] border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
            {supplierId ? "Busca un producto y pulsa Enter para agregarlo a la orden." : "Elige un proveedor para ver sus productos."}
          </p>
        ) : (
          <ul className="space-y-3">
            {lines.map((line) => {
              const product = products.find((item) => item.id === line.productId);
              return (
                <li key={line.productId} className="grid grid-cols-[1fr_1fr_1fr_2.75rem] items-end gap-2 border-b border-slate-200 pb-3">
                  <p className="col-span-4 text-sm font-semibold text-slate-900">
                    {product?.name} <span className="font-normal text-slate-500">({product?.sku})</span>
                  </p>
                  <Field label="Cantidad">
                    <Input
                      id={`cantidad-${line.productId}`}
                      type="number"
                      min={1}
                      value={line.quantity}
                      disabled={!canBuy}
                      onChange={(event) => updateLine(line.productId, { quantity: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        event.preventDefault();
                        document.getElementById("buscar-producto")?.focus();
                      }}
                    />
                  </Field>
                  <Field label="Costo unitario">
                    <Input type="number" min={0} step="0.01" value={line.unitCost} disabled={!canBuy} onChange={(event) => updateLine(line.productId, { unitCost: Math.max(0, Number(event.target.value) || 0) })} />
                  </Field>
                  <div>
                    <p className="text-sm font-medium text-slate-700">Importe</p>
                    <p className="flex h-11 items-center font-display text-lg font-bold">{money(line.quantity * line.unitCost)}</p>
                  </div>
                  <button
                    type="button"
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                    aria-label={`Quitar ${product?.name ?? "producto"}`}
                    disabled={!canBuy}
                    onClick={() => setLines((current) => current.filter((item) => item.productId !== line.productId))}
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex items-end justify-between gap-3">
          <p className="text-sm text-slate-500">
            Costos sin IGV
            <br />
            IGV {money(totals.igv)}
          </p>
          <div className="text-right">
            <p className="text-sm text-slate-500">Total de la orden</p>
            <p className="font-display text-[2rem] font-bold leading-tight">{money(totals.total)}</p>
          </div>
        </div>

        <Button size="lg" className="w-full" disabled={!canBuy || !ready} loading={save.isPending} onClick={() => saveOrder(false)}>
          Guardar orden
        </Button>
        <Button size="lg" variant="outline" className="w-full" disabled={!canBuy || !ready || save.isPending} onClick={() => saveOrder(true)}>
          Recibir mercadería y sumar al stock
        </Button>
      </div>
      {receiving ? <ReceiveDialog orderId={receiving} onClose={() => setReceiving(null)} /> : null}
    </Card>
  );
}

function ReceiveDialog({ orderId, onClose }: { orderId: number; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [documentType, setDocumentType] = useState("Factura");
  const [documentNumber, setDocumentNumber] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");

  const receive = useMutation({
    mutationFn: () => api.patch(`/api/purchase-orders/${orderId}`, { action: "recibir", documentType, documentNumber, method }),
    onSuccess: async () => {
      toast.success("Mercadería recibida", "El stock, el costo promedio y la caja ya están actualizados.");
      await queryClient.invalidateQueries();
      onClose();
    },
    onError: (error) => toast.error("No se pudo recibir la orden", error.message),
  });

  return (
    <Modal
      open
      onClose={onClose}
      title="Recibir mercadería"
      description="Suma al stock y registra el pago al proveedor. Si cierras, la orden queda pendiente."
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Ahora no</Button>
          <Button loading={receive.isPending} onClick={() => receive.mutate()}>Sumar al stock</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Comprobante">
          <Select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
            {["Factura", "Boleta", "Guía", "Otro"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
        </Field>
        <Field label="Número" hint="opcional">
          <Input value={documentNumber} maxLength={30} placeholder="F001-000123" onChange={(event) => setDocumentNumber(event.target.value)} />
        </Field>
        <Field label="Pagado con" className="sm:col-span-2">
          <Select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {Object.entries(METHOD_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

const ORDER_TONES = { pendiente: "warning", recibida: "success", anulada: "neutral" } as const;

function Orders() {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [receiving, setReceiving] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState<PurchaseOrder | null>(null);
  const query = useQuery({ queryKey: ["purchase-orders"], queryFn: () => api.get<PurchaseOrder[]>("/api/purchase-orders") });
  const orders = query.data ?? [];
  const canBuy = can("admin", "almacenero");

  const cancel = useMutation({
    mutationFn: (id: number) => api.patch(`/api/purchase-orders/${id}`, { action: "anular" }),
    onSuccess: async () => {
      toast.success("Orden anulada");
      setCancelling(null);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error("No se pudo anular la orden", error.message),
  });

  return (
    <Card>
      <CardHeader title="Órdenes de compra" />
      {query.isLoading ? (
        <Spinner />
      ) : orders.length === 0 ? (
        <p className="px-5 py-6 text-slate-500">Aún no hay órdenes. Guarda una para pedir mercadería a un proveedor.</p>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Orden</TH>
              <TH>Fecha</TH>
              <TH>Proveedor</TH>
              <TH>Productos</TH>
              <TH className="text-right">Total</TH>
              <TH>Estado</TH>
              <TH className="text-right">Acción</TH>
            </TR>
          </THead>
          <TBody>
            {orders.map((order) => (
              <TR key={order.id}>
                <TD className="whitespace-nowrap font-semibold">{order.number}</TD>
                <TD className="whitespace-nowrap text-slate-500">{date(order.createdAt)}</TD>
                <TD>{order.supplierName}</TD>
                <TD className="min-w-56 text-sm">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</TD>
                <TD className="whitespace-nowrap text-right font-semibold">{money(order.total)}</TD>
                <TD>
                  <Badge tone={ORDER_TONES[order.status]}>{order.status === "pendiente" ? "Pendiente" : order.status === "recibida" ? "Recibida" : "Anulada"}</Badge>
                </TD>
                <TD>
                  {order.status === "pendiente" && canBuy ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="secondary" onClick={() => setReceiving(order.id)}>Recibir</Button>
                      <Button size="sm" variant="ghost" onClick={() => setCancelling(order)}>Anular</Button>
                    </div>
                  ) : null}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      {receiving ? <ReceiveDialog orderId={receiving} onClose={() => setReceiving(null)} /> : null}
      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={`Anular ${cancelling?.number ?? ""}`}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelling(null)}>Volver</Button>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancelling && cancel.mutate(cancelling.id)}>Anular orden</Button>
          </>
        }
      >
        <p>La orden a {cancelling?.supplierName} ya no podrá recibirse.</p>
      </Modal>
    </Card>
  );
}

function History() {
  const [from, setFrom] = useState(daysAgoInput(29));
  const [to, setTo] = useState(todayInput());
  const [search, setSearch] = useState("");
  const query = usePurchases({ from, to, search: search || undefined });
  const [detail, setDetail] = useState<Purchase | null>(null);

  return (
    <Card>
      <CardHeader
        title="Compras recibidas"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" aria-label="Desde" value={from} onChange={(event) => setFrom(event.target.value)} className="w-40" />
            <Input type="date" aria-label="Hasta" value={to} onChange={(event) => setTo(event.target.value)} className="w-40" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Proveedor o documento" className="w-56" />
          </div>
        }
      />
      {query.isLoading ? (
        <Spinner label="Cargando compras…" />
      ) : (query.data?.length ?? 0) === 0 ? (
        <EmptyState title="No hay compras en el rango" />
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Compra</TH>
              <TH>Fecha</TH>
              <TH>Proveedor</TH>
              <TH>Documento</TH>
              <TH className="text-right">Productos</TH>
              <TH className="text-right">Total</TH>
              <TH>Estado</TH>
            </TR>
          </THead>
          <TBody>
            {query.data?.map((purchase) => (
              <TR key={purchase.id} onClick={() => setDetail(purchase)}>
                <TD className="whitespace-nowrap font-semibold">{purchase.number ?? "—"}</TD>
                <TD className="whitespace-nowrap text-slate-500">{dateTime(purchase.createdAt)}</TD>
                <TD>{purchase.supplierName}</TD>
                <TD className="whitespace-nowrap">{purchase.documentType} {purchase.documentNumber ?? ""}</TD>
                <TD className="text-right">{purchase.items.length}</TD>
                <TD className="whitespace-nowrap text-right font-semibold">{money(purchase.total)}</TD>
                <TD>
                  <Badge tone={purchase.status === "registrada" ? "success" : "danger"}>
                    {purchase.status === "registrada" ? "Registrada" : "Anulada"}
                  </Badge>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Compra ${detail?.number ?? ""}`}
        description={detail ? `${detail.supplierName}, ${date(detail.createdAt)}` : undefined}
      >
        {detail ? <PurchaseDetail purchase={detail} /> : null}
      </Modal>
    </Card>
  );
}

function PurchaseDetail({ purchase }: { purchase: Purchase }) {
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Proveedor</p>
          <p className="font-medium text-slate-900">{purchase.supplierName}</p>
          <p className="text-xs text-slate-500">RUC {purchase.supplierRuc}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Documento</p>
          <p className="font-medium text-slate-900">
            {purchase.documentType} {purchase.documentNumber ?? ""}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Pago</p>
          <p className="font-medium text-slate-900">{METHOD_LABELS[purchase.method] ?? purchase.method}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Registrado por</p>
          <p className="font-medium text-slate-900">{purchase.userName}</p>
        </div>
      </div>

      <Table>
        <THead>
          <TR>
            <TH>Producto</TH>
            <TH className="text-right">Cant.</TH>
            <TH className="text-right">Costo unit.</TH>
            <TH className="text-right">Importe</TH>
          </TR>
        </THead>
        <TBody>
          {purchase.items.map((item) => (
            <TR key={item.id}>
              <TD>
                <p>{item.name}</p>
                <p className="text-xs text-slate-500">{item.sku}</p>
              </TD>
              <TD className="text-right">{item.quantity}</TD>
              <TD className="text-right">{money(item.unitCost)}</TD>
              <TD className="text-right font-semibold">{money(item.lineSubtotal)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>

      <div className="ml-auto w-full max-w-[240px] space-y-1 rounded-lg border border-slate-200 p-3">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal</span>
          <span>{money(purchase.subtotal)}</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>IGV 18 %</span>
          <span>{money(purchase.igv)}</span>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-sm font-semibold text-slate-900">
          <span>Total</span>
          <span>{money(purchase.total)}</span>
        </div>
      </div>
    </div>
  );
}
