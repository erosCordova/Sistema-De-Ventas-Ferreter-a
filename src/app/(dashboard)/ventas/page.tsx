"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  CreditCard,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Smartphone,
  Landmark,
} from "lucide-react";
import { api, buildQuery } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCreateSale, useProducts, useSales } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { daysAgoInput, dateTime, money, METHOD_LABELS, todayInput } from "@/lib/format";
import type { PaymentMethod, Product, Sale } from "@/lib/types";
import type { PublicReceipt } from "@/lib/store-types";
import { netAt } from "@/core/list-price";
import { computeTotals } from "@/core/money";
import { changeDue, mailtoLink, priceWithIgv, whatsappLink } from "@/core/store";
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
import { PdfButton } from "@/components/pdf-button";
import { downloadPdf, sharePdf, useCanSharePdf } from "@/lib/pdf-download";
import { receiptPdf, salesHistoryPdf } from "@/lib/report-pdfs";

type CartLine = { product: Product; quantity: number };

const STEP = "flex h-11 w-11 items-center justify-center rounded-lg border-[1.5px] border-slate-300 hover:bg-slate-100";

const METHODS: { value: PaymentMethod; label: string; icon: typeof Banknote }[] = [
  { value: "efectivo", label: "Efectivo", icon: Banknote },
  { value: "tarjeta", label: "Tarjeta", icon: CreditCard },
  { value: "yape", label: "Yape / Plin", icon: Smartphone },
  { value: "transferencia", label: "Transferencia", icon: Landmark },
];

export default function VentasPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<"nueva" | "historial">("nueva");

  // Nueva venta
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState("Cliente varios");
  const [customerDoc, setCustomerDoc] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [createdSale, setCreatedSale] = useState<Sale | null>(null);
  const [received, setReceived] = useState("");
  const [givenChange, setGivenChange] = useState<number | null>(null);

  const productsQuery = useProducts({ search: search || undefined, category: category || undefined });
  const createSale = useCreateSale();

  // Historial
  const [from, setFrom] = useState(daysAgoInput(29));
  const [to, setTo] = useState(todayInput());
  const [historySearch, setHistorySearch] = useState("");
  const [status, setStatus] = useState("");
  const salesQuery = useSales({
    from,
    to,
    search: historySearch || undefined,
    status: status || undefined,
  });
  const [detail, setDetail] = useState<Sale | null>(null);

  const totals = useMemo(
    () => computeTotals(cart.reduce((acc, line) => acc + netAt(line.product, line.quantity) * line.quantity, 0)),
    [cart],
  );

  const change =
    method === "efectivo" && received ? changeDue(totals.total, Number(received)) : null;
  const notEnoughCash = method === "efectivo" && received !== "" && change === null;

  function addToCart(product: Product) {
    if (product.stock <= 0) {
      toast.error("Sin stock", `${product.name} no tiene unidades disponibles.`);
      return;
    }
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) {
          toast.error("Stock insuficiente", `Solo hay ${product.stock} unidad(es) de ${product.name}.`);
          return current;
        }
        return current.map((line) =>
          line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [...current, { product, quantity: 1 }];
    });
  }

  function updateQuantity(productId: number, quantity: number) {
    setCart((current) =>
      current
        .map((line) => {
          if (line.product.id !== productId) return line;
          const next = Math.max(0, Math.min(quantity, line.product.stock));
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0),
    );
  }

  async function submitSale() {
    if (cart.length === 0) {
      toast.error("Carrito vacío", "Agrega al menos un producto para registrar la venta.");
      return;
    }
    if (notEnoughCash) {
      toast.error("Falta dinero", "El monto recibido no cubre el total.");
      return;
    }
    try {
      const sale = await createSale.mutateAsync({
        customerName: customerName.trim() || "Cliente varios",
        customerDoc: customerDoc.trim() || undefined,
        method,
        items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
      });
      toast.success(`Venta ${sale.number} registrada`, `Total cobrado: ${money(sale.total)}`);
      setCreatedSale(sale);
      setGivenChange(change);
      setReceived("");
      setCart([]);
      setCustomerName("Cliente varios");
      setCustomerDoc("");
      setMethod("efectivo");
    } catch (error) {
      toast.error("No se pudo registrar la venta", error instanceof Error ? error.message : undefined);
    }
  }

  const canSell = can("admin", "vendedor");

  const quickAmounts = [totals.total, 100, 200].filter((amount, index) => index === 0 || amount > totals.total);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="display-title text-[clamp(1.8rem,4.2vw,3.1rem)]">Caja</h1>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "nueva", label: "Nueva venta" },
            { value: "historial", label: "Ventas anteriores" },
          ]}
        />
      </div>

      {tab === "nueva" ? (
        <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1.15fr_19rem]">
          <section aria-label="Productos" className="min-w-0 space-y-3 lg:row-span-2 xl:row-span-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-acero-700" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  // Un lector de códigos escribe el SKU y pulsa Enter.
                  if (event.key !== "Enter") return;
                  const list = productsQuery.data?.data ?? [];
                  const match = list.find((item) => item.sku.toLowerCase() === search.trim().toLowerCase()) ?? (list.length === 1 ? list[0] : null);
                  if (match && canSell) {
                    addToCart(match);
                    setSearch("");
                  }
                }}
                placeholder="Escanea el código o escribe el producto"
                aria-label="Buscar producto"
                className="h-13 w-full rounded-lg border-2 border-acero-700 bg-white pl-12 pr-3 text-base focus:outline-none focus:ring-3 focus:ring-huincha-400"
              />
            </div>
            <Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Categoría">
              <option value="">Todas las categorías</option>
              {(productsQuery.data?.categories ?? []).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>

            {productsQuery.isLoading ? (
              <Spinner label="Cargando catálogo…" />
            ) : (productsQuery.data?.data.length ?? 0) === 0 ? (
              <EmptyState title="Sin resultados" description="Prueba con otro nombre o categoría." />
            ) : (
              <div className="grid max-h-[46vh] grid-cols-2 lg:max-h-[70vh] gap-2 overflow-y-auto pb-1">
                {productsQuery.data?.data.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addToCart(product)}
                    disabled={!canSell || product.stock === 0}
                    className="flex min-h-24 flex-col justify-between gap-1 rounded-lg border-2 border-transparent bg-white p-3 text-left enabled:hover:border-acero-700 disabled:opacity-55"
                  >
                    {product.variant && product.name.endsWith(` ${product.variant}`) ? (
                      // La medida va aparte: es lo que distingue una ficha de otra.
                      <span className="leading-snug">
                        <span className="line-clamp-2 text-xs text-slate-600">{product.name.slice(0, -product.variant.length - 1)}</span>
                        <span className="block text-base font-bold">{product.variant}</span>
                      </span>
                    ) : (
                      <span className="line-clamp-2 text-sm font-semibold leading-snug">{product.name}</span>
                    )}
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="font-display text-xl font-bold">{money(priceWithIgv(product.net))}</span>
                      <span className={cn("text-xs", product.lowStock ? "font-semibold text-rose-600" : "text-slate-500")}>
                        {product.stock === 0 ? "Agotado" : `Stock ${product.stock}`}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Venta actual" className="min-w-0 rounded-xl bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold uppercase tracking-wide">Venta actual</h2>
              {cart.length > 0 ? (
                <button type="button" onClick={() => setCart([])} className="min-h-10 text-sm font-semibold text-rose-600">
                  Vaciar venta
                </button>
              ) : null}
            </div>

            {cart.length === 0 ? (
              <p className="py-10 text-center text-slate-500">Escanea o toca un producto para empezar la venta.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-200">
                {cart.map((line) => (
                  <li key={line.product.id} className="py-3">
                    <p className="font-semibold leading-snug">{line.product.name}</p>
                    <p className="text-sm text-slate-500">
                      {money(priceWithIgv(netAt(line.product, line.quantity)))} por {line.product.unit.toLowerCase()}
                      {netAt(line.product, line.quantity) < line.product.net ? <span className="ml-2 font-semibold text-emerald-700">precio por caja</span> : null}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button type="button" className={STEP} onClick={() => updateQuantity(line.product.id, line.quantity - 1)} aria-label={`Quitar uno de ${line.product.name}`}>
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={line.product.stock}
                          value={line.quantity}
                          onChange={(event) => updateQuantity(line.product.id, Number(event.target.value) || 0)}
                          aria-label={`Cantidad de ${line.product.name}`}
                          className="h-11 w-16 rounded-lg border-[1.5px] border-slate-300 text-center font-semibold"
                        />
                        <button type="button" className={STEP} onClick={() => updateQuantity(line.product.id, line.quantity + 1)} aria-label={`Agregar uno de ${line.product.name}`}>
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <span className="font-display text-xl font-bold">{money(priceWithIgv(netAt(line.product, line.quantity) * line.quantity))}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-[1.5fr_1fr]">
              <Field label="Cliente">
                <Input value={customerName} onChange={(event) => setCustomerName(event.target.value)} disabled={!canSell} />
              </Field>
              <Field label="DNI o RUC" hint="opcional">
                <Input value={customerDoc} inputMode="numeric" onChange={(event) => setCustomerDoc(event.target.value)} disabled={!canSell} />
              </Field>
            </div>
          </section>

          <section aria-label="Cobro" className="space-y-4 rounded-xl border border-acero-600 bg-acero-800 p-5 text-white xl:sticky xl:top-4">
            <div>
              <p className="text-sm text-acero-200">Total a cobrar</p>
              <p className="font-display text-[3.25rem] font-bold leading-none" aria-live="polite">{money(totals.total)}</p>
              <p className="mt-1 text-sm text-acero-200">
                Incluye IGV {money(totals.igv)}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Método de pago">
              {METHODS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={method === item.value}
                  onClick={() => setMethod(item.value)}
                  className={cn(
                    "flex min-h-13 min-w-0 items-center justify-center gap-1.5 rounded-lg border-[1.5px] px-1 text-xs font-semibold",
                    method === item.value ? "border-huincha-400 bg-huincha-400 text-black" : "border-acero-400 text-white hover:bg-acero-600",
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              ))}
            </div>

            {method === "efectivo" ? (
              <div className="space-y-2">
                <label className="block">
                  <span className="text-sm text-acero-200">Efectivo recibido (S/)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.10"
                    inputMode="decimal"
                    value={received}
                    onChange={(event) => setReceived(event.target.value)}
                    disabled={!canSell}
                    className="mt-1 h-14 w-full rounded-lg bg-white px-3 font-display text-[1.75rem] font-bold text-slate-900 focus:outline-none focus:ring-3 focus:ring-huincha-400"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {quickAmounts.map((amount, index) => (
                    <button
                      key={amount}
                      type="button"
                      disabled={!canSell || cart.length === 0}
                      onClick={() => setReceived(String(amount))}
                      className="min-h-11 rounded-lg border-[1.5px] border-acero-400 text-sm font-semibold hover:bg-acero-600 disabled:opacity-50"
                    >
                      {index === 0 ? "Exacto" : `S/ ${amount}`}
                    </button>
                  ))}
                </div>
                <div className={cn("rounded-lg px-4 py-3", notEnoughCash ? "bg-rose-50 text-rose-600" : "bg-huincha-400 text-black")} aria-live="polite">
                  <p className="text-sm font-semibold">{notEnoughCash ? "Falta" : "Vuelto"}</p>
                  <p className="font-display text-5xl font-bold leading-none">
                    {money(notEnoughCash ? totals.total - Number(received) : (change ?? 0))}
                  </p>
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-acero-600 px-4 py-3">Verifica el abono en la cuenta de la tienda antes de cobrar.</p>
            )}

            <button
              type="button"
              onClick={submitSale}
              disabled={!canSell || cart.length === 0 || notEnoughCash || createSale.isPending}
              className="min-h-14 w-full rounded-full bg-[#fff] font-display text-base font-bold uppercase tracking-[0.1em] text-black enabled:hover:bg-huincha-400 disabled:opacity-40"
            >
              {createSale.isPending ? "Registrando…" : "Registrar venta"}
            </button>
            {!canSell ? <p className="text-center text-sm text-acero-200">Tu rol permite consultar, no registrar ventas.</p> : null}
          </section>
        </div>
      ) : (
        <Card>
          <CardHeader
            title="Historial de ventas"
            description="Filtra por fecha, cliente o estado del comprobante"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <PdfButton
                  filename={`ventas_${from}_a_${to}.pdf`}
                  disabled={(salesQuery.data?.length ?? 0) === 0}
                  build={async () =>
                    salesHistoryPdf(
                      await api.get<Sale[]>(
                        `/api/sales${buildQuery({ from, to, search: historySearch || undefined, status: status || undefined, limit: 5000 })}`,
                      ),
                      from,
                      to,
                    )
                  }
                />
                <Input
                  type="date"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  className="h-9 w-[140px]"
                />
                <Input
                  type="date"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  className="h-9 w-[140px]"
                />
                <Input
                  value={historySearch}
                  onChange={(event) => setHistorySearch(event.target.value)}
                  placeholder="Cliente o comprobante"
                  className="h-9 w-[190px]"
                />
                <Select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                  className="h-9 w-[140px]"
                >
                  <option value="">Todos</option>
                  <option value="completada">Completadas</option>
                  <option value="anulada">Anuladas</option>
                </Select>
              </div>
            }
          />
          <CardBody className="px-0 py-0">
            {salesQuery.isLoading ? (
              <Spinner label="Cargando ventas…" />
            ) : (salesQuery.data?.length ?? 0) === 0 ? (
              <EmptyState
                icon={<ShoppingCart className="h-5 w-5" />}
                title="No hay ventas en el rango"
                description="Ajusta las fechas o registra una nueva venta."
              />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Comprobante</TH>
                    <TH>Fecha</TH>
                    <TH>Cliente</TH>
                    <TH>Vendedor</TH>
                    <TH>Pago</TH>
                    <TH className="text-right">Ítems</TH>
                    <TH className="text-right">Total</TH>
                    <TH>Estado</TH>
                  </TR>
                </THead>
                <TBody>
                  {salesQuery.data?.map((sale) => (
                    <TR key={sale.id} onClick={() => setDetail(sale)}>
                      <TD className="text-xs text-slate-700">{sale.number ?? "—"}</TD>
                      <TD className="whitespace-nowrap text-xs text-slate-500">
                        {dateTime(sale.createdAt)}
                      </TD>
                      <TD>
                        <p className="text-xs text-slate-800">{sale.customerName}</p>
                        <p className="text-xs text-slate-400">{sale.customerDoc ?? "—"}</p>
                      </TD>
                      <TD className="text-xs text-slate-600">{sale.userName}</TD>
                      <TD className="text-xs text-slate-600">
                        {METHOD_LABELS[sale.method] ?? sale.method}
                      </TD>
                      <TD className="text-right text-xs">{sale.items.length}</TD>
                      <TD className="text-right text-xs font-semibold text-slate-900">
                        {money(sale.total)}
                      </TD>
                      <TD>
                        <Badge tone={sale.status === "completada" ? "success" : "danger"}>
                          {sale.status === "completada" ? "Completada" : "Anulada"}
                        </Badge>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardBody>
        </Card>
      )}

      <Modal
        open={Boolean(createdSale)}
        onClose={() => setCreatedSale(null)}
        title={`Venta ${createdSale?.number ?? ""} registrada`}
        description="El stock, el Kardex y la caja ya fueron actualizados."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreatedSale(null)}>
              Cerrar
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Imprimir
            </Button>
          </>
        }
      >
        {createdSale ? (
          <div className="space-y-4">
            {givenChange !== null ? (
              <p className="flex items-center justify-between rounded-lg bg-emerald-50 p-3 text-emerald-800">
                <span className="text-sm font-medium">Vuelto a entregar</span>
                <span className="text-2xl font-semibold">{money(givenChange)}</span>
              </p>
            ) : null}
            <SaleTicket sale={createdSale} />
            <SendReceipt key={createdSale.id} sale={createdSale} />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Comprobante ${detail?.number ?? ""}`}
        description={detail ? `${dateTime(detail.createdAt)} · ${detail.userName}` : undefined}
      >
        {detail ? (
          <div className="space-y-4">
            <SaleTicket sale={detail} />
            <SendReceipt key={detail.id} sale={detail} />
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

/** Envía el detalle por WhatsApp o correo desde el equipo del vendedor. */
function SendReceipt({ sale }: { sale: Sale }) {
  const toast = useToast();
  const [contact, setContact] = useState("");
  const isEmail = contact.includes("@");
  const canShare = useCanSharePdf();
  const receipt = useQuery({
    queryKey: ["public-receipt", sale.receiptToken],
    queryFn: () => api.get<PublicReceipt>(`/api/store/receipts/${encodeURIComponent(sale.receiptToken)}`),
  });
  const filename = `nota-de-venta-${sale.number ?? sale.id}.pdf`;
  const link = `${window.location.origin}/tienda/comprobante/${sale.receiptToken}`;
  const text = [
    `Nota de venta ${sale.number ?? ""}`,
    `Total (incluye IGV): ${money(sale.total)}`,
    `Vela o guárdala en PDF aquí: ${link}`,
    "Gracias por tu compra.",
  ].join("\n");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Enlace copiado", "Pégalo en el chat del cliente.");
    } catch {
      toast.error("No se pudo copiar", "Abre el comprobante y copia la dirección.");
    }
  }

  return (
    <div className="no-print space-y-2 text-xs">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Enviar al cliente" hint="celular o correo" className="flex-1">
          <Input value={contact} onChange={(event) => setContact(event.target.value)} placeholder="9XX XXX XXX o correo" />
        </Field>
        <a
          className="inline-flex h-10 items-center rounded-lg border border-slate-300 px-4 font-medium text-slate-700 hover:bg-slate-50"
          href={isEmail ? mailtoLink(contact.trim(), `Nota de venta ${sale.number ?? ""}`, text) : whatsappLink(contact, text)}
          target="_blank"
          rel="noreferrer"
        >
          {isEmail ? "Enviar por correo" : "Enviar por WhatsApp"}
        </a>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!receipt.data}
          onClick={() => receipt.data && downloadPdf(filename, receiptPdf(receipt.data))}
        >
          Descargar PDF
        </Button>
        {canShare ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!receipt.data}
            onClick={() => {
              if (!receipt.data) return;
              sharePdf(filename, receiptPdf(receipt.data)).catch(() =>
                toast.error("No se pudo compartir", "Usa «Descargar PDF» y adjunta el archivo en el chat."),
              );
            }}
          >
            Enviar el PDF
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-4 font-medium">
        <a className="text-acero-700 hover:underline" href={link} target="_blank" rel="noreferrer">Abrir comprobante</a>
        <button type="button" className="text-acero-700 hover:underline" onClick={copyLink}>Copiar enlace</button>
      </div>
    </div>
  );
}

export function SaleTicket({ sale }: { sale: Sale }) {
  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-start justify-between gap-4 rounded-lg bg-slate-50 p-3">
        <div>
          <p className="text-xs text-slate-500">Cliente</p>
          <p className="font-medium text-slate-900">{sale.customerName}</p>
          <p className="text-xs text-slate-500">{sale.customerDoc ?? "Sin documento"}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Estado</p>
          <Badge tone={sale.status === "completada" ? "success" : "danger"}>
            {sale.status === "completada" ? "Completada" : "Anulada"}
          </Badge>
          <p className="mt-1 text-xs text-slate-500">{METHOD_LABELS[sale.method] ?? sale.method}</p>
        </div>
      </div>

      <Table>
        <THead>
          <TR>
            <TH>Producto</TH>
            <TH className="text-right">Cant.</TH>
            <TH className="hidden text-right sm:table-cell">P. unit.</TH>
            <TH className="text-right">Importe</TH>
          </TR>
        </THead>
        <TBody>
          {sale.items.map((item) => (
            <TR key={item.id}>
              <TD>
                <p className="text-xs text-slate-800">{item.name}</p>
                <p className="text-xs text-slate-400">{item.sku}</p>
                <p className="text-xs text-slate-500 sm:hidden">{money(item.unitPrice)} c/u</p>
              </TD>
              <TD className="text-right text-xs">{item.quantity}</TD>
              <TD className="hidden text-right text-xs sm:table-cell">{money(item.unitPrice)}</TD>
              <TD className="text-right text-xs font-medium">{money(item.lineSubtotal)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>

      <div className="ml-auto w-full max-w-[240px] space-y-1 rounded-lg border border-slate-200 p-3">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal</span>
          <span>{money(sale.subtotal)}</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>IGV 18 %</span>
          <span>{money(sale.igv)}</span>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1 text-sm font-semibold text-slate-900">
          <span>Total</span>
          <span>{money(sale.total)}</span>
        </div>
      </div>
    </div>
  );
}
