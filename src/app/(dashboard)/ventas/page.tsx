"use client";

import { useMemo, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Smartphone,
  Trash2,
  Landmark,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useCreateSale, useProducts, useSales } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { daysAgoInput, dateTime, money, METHOD_LABELS, todayInput } from "@/lib/format";
import type { PaymentMethod, Product, Sale } from "@/lib/types";
import { changeDue, mailtoLink, whatsappLink } from "@/core/store";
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
  Tabs,
  cn,
} from "@/components/ui";

type CartLine = { product: Product; quantity: number };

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

  const totals = useMemo(() => {
    const subtotal = cart.reduce((acc, line) => acc + line.product.price * line.quantity, 0);
    const igv = subtotal * 0.18;
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      igv: Math.round(igv * 100) / 100,
      total: Math.round((subtotal + igv) * 100) / 100,
    };
  }, [cart]);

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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ventas"
        description="Emite boletas con IGV, descuenta stock y registra el ingreso en caja."
        actions={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "nueva", label: "Nueva venta", icon: <ShoppingCart className="h-3.5 w-3.5" /> },
              { value: "historial", label: "Historial" },
            ]}
          />
        }
      />

      {tab === "nueva" ? (
        <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
          <Card className="min-w-0">
            <CardHeader title="Catálogo" description="Busca por nombre o SKU y agrega al carrito" />
            <CardBody className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Buscar producto…"
                    className="pl-9"
                  />
                </div>
                <Select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  className="sm:w-52"
                >
                  <option value="">Todas las categorías</option>
                  {(productsQuery.data?.categories ?? []).map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </div>

              {productsQuery.isLoading ? (
                <Spinner label="Cargando catálogo…" />
              ) : (productsQuery.data?.data.length ?? 0) === 0 ? (
                <EmptyState title="Sin resultados" description="Prueba con otro nombre o categoría." />
              ) : (
                <div className="grid max-h-[520px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {productsQuery.data?.data.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={!canSell}
                      className={cn(
                        "flex flex-col gap-1 rounded-lg border border-slate-200 p-3 text-left transition",
                        canSell ? "hover:border-indigo-300 hover:bg-indigo-50/40" : "opacity-60",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-2 text-xs font-medium text-slate-800">{product.name}</p>
                        <span className="shrink-0 text-xs font-semibold text-slate-900">
                          {money(product.price)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-slate-400">{product.sku}</span>
                        <Badge tone={product.stock === 0 ? "danger" : product.lowStock ? "warning" : "success"}>
                          {product.stock} {product.unit}
                        </Badge>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card className="h-fit min-w-0">
            <CardHeader
              title="Carrito"
              description={`${cart.length} línea(s)`}
              actions={
                cart.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-medium text-rose-600 hover:underline"
                  >
                    Vaciar
                  </button>
                ) : null
              }
            />
            <CardBody className="space-y-4">
              {cart.length === 0 ? (
                <EmptyState
                  icon={<ShoppingCart className="h-5 w-5" />}
                  title="Carrito vacío"
                  description="Agrega productos del catálogo para comenzar la venta."
                />
              ) : (
                <ul className="space-y-2">
                  {cart.map((line) => (
                    <li key={line.product.id} className="rounded-lg border border-slate-200 p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-slate-800">
                            {line.product.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {money(line.product.price)} · {line.product.unit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateQuantity(line.product.id, 0)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="Quitar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQuantity(line.product.id, line.quantity - 1)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                            aria-label="Disminuir"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={line.product.stock}
                            value={line.quantity}
                            onChange={(event) =>
                              updateQuantity(line.product.id, Number(event.target.value) || 0)
                            }
                            className="h-7 w-14 rounded border border-slate-200 text-center text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => updateQuantity(line.product.id, line.quantity + 1)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                            aria-label="Aumentar"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <span className="text-xs font-semibold text-slate-900">
                          {money(line.product.price * line.quantity)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Cliente" className="sm:col-span-2">
                  <Input
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Cliente varios"
                    disabled={!canSell}
                  />
                </Field>
                <Field label="DNI / RUC" hint="opcional">
                  <Input
                    value={customerDoc}
                    onChange={(event) => setCustomerDoc(event.target.value)}
                    placeholder="10456789012"
                    disabled={!canSell}
                  />
                </Field>
                <Field label="Método de pago">
                  <Select
                    value={method}
                    onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                    disabled={!canSell}
                  >
                    {METHODS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal (sin IGV)</span>
                  <span>{money(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>IGV 18 %</span>
                  <span>{money(totals.igv)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-semibold text-slate-900">
                  <span>Total a cobrar</span>
                  <span>{money(totals.total)}</span>
                </div>
              </div>

              {method === "efectivo" && canSell ? (
                <div className="space-y-2">
                  <Field label="Recibido (S/)" hint="para calcular el vuelto">
                    <Input
                      type="number"
                      min={0}
                      step="0.10"
                      value={received}
                      onChange={(event) => setReceived(event.target.value)}
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    {[totals.total, 20, 50, 100, 200]
                      .filter((amount, index) => index === 0 || amount > totals.total)
                      .map((amount, index) => (
                        <Button key={amount} size="sm" variant="outline" type="button" onClick={() => setReceived(String(amount))}>
                          {index === 0 ? "Exacto" : money(amount)}
                        </Button>
                      ))}
                  </div>
                  {received ? (
                    <p className={cn("flex justify-between text-sm font-semibold", notEnoughCash ? "text-rose-600" : "text-emerald-700")} aria-live="polite">
                      <span>{notEnoughCash ? "Falta dinero" : "Vuelto"}</span>
                      <span>{money(notEnoughCash ? totals.total - Number(received) : change)}</span>
                    </p>
                  ) : null}
                </div>
              ) : null}

              <Button
                className="w-full"
                size="lg"
                onClick={submitSale}
                loading={createSale.isPending}
                disabled={!canSell || cart.length === 0 || notEnoughCash}
              >
                <CheckCircle2 className="h-4 w-4" />
                Registrar venta
              </Button>
              {!canSell ? (
                <p className="text-center text-[11px] text-slate-500">
                  Tu rol permite consultar ventas, pero no registrarlas.
                </p>
              ) : null}
            </CardBody>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader
            title="Historial de ventas"
            description="Filtra por fecha, cliente o estado del comprobante"
            actions={
              <div className="flex flex-wrap items-center gap-2">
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
                      <TD className="font-mono text-[11px] text-slate-700">{sale.number ?? "—"}</TD>
                      <TD className="whitespace-nowrap text-[11px] text-slate-500">
                        {dateTime(sale.createdAt)}
                      </TD>
                      <TD>
                        <p className="text-xs text-slate-800">{sale.customerName}</p>
                        <p className="text-[11px] text-slate-400">{sale.customerDoc ?? "—"}</p>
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
        {detail ? <SaleTicket sale={detail} /> : null}
      </Modal>
    </div>
  );
}

/** Envía el detalle por WhatsApp o correo desde el equipo del vendedor. */
function SendReceipt({ sale }: { sale: Sale }) {
  const [contact, setContact] = useState("");
  const isEmail = contact.includes("@");
  const text = [
    `Nota de venta ${sale.number ?? ""}`,
    ...sale.items.map((item) => `${item.quantity} x ${item.name}`),
    `Total (incluye IGV): ${money(sale.total)}`,
    "Gracias por tu compra.",
  ].join("\n");

  return (
    <div className="no-print flex flex-wrap items-end gap-2 text-xs">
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
  );
}

export function SaleTicket({ sale }: { sale: Sale }) {
  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-start justify-between gap-4 rounded-lg bg-slate-50 p-3">
        <div>
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Cliente</p>
          <p className="font-medium text-slate-900">{sale.customerName}</p>
          <p className="text-[11px] text-slate-500">{sale.customerDoc ?? "Sin documento"}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Estado</p>
          <Badge tone={sale.status === "completada" ? "success" : "danger"}>
            {sale.status === "completada" ? "Completada" : "Anulada"}
          </Badge>
          <p className="mt-1 text-[11px] text-slate-500">{METHOD_LABELS[sale.method] ?? sale.method}</p>
        </div>
      </div>

      <Table>
        <THead>
          <TR>
            <TH>Producto</TH>
            <TH className="text-right">Cant.</TH>
            <TH className="text-right">P. unit.</TH>
            <TH className="text-right">Importe</TH>
          </TR>
        </THead>
        <TBody>
          {sale.items.map((item) => (
            <TR key={item.id}>
              <TD>
                <p className="text-xs text-slate-800">{item.name}</p>
                <p className="font-mono text-[10px] text-slate-400">{item.sku}</p>
              </TD>
              <TD className="text-right text-xs">{item.quantity}</TD>
              <TD className="text-right text-xs">{money(item.unitPrice)}</TD>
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
