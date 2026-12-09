"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, FileText, Plus, Trash2, Truck } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useCreatePurchase, useProducts, usePurchases, useSuppliers } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { daysAgoInput, date, dateTime, money, METHOD_LABELS, todayInput } from "@/lib/format";
import type { PaymentMethod, Purchase } from "@/lib/types";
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
} from "@/components/ui";

type Line = { key: number; productId: number | ""; quantity: number; unitCost: number };

const newLine = (): Line => ({ key: Date.now() + Math.random(), productId: "", quantity: 1, unitCost: 0 });

export default function ComprasPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<"nueva" | "historial">("nueva");

  const productsQuery = useProducts({});
  const suppliersQuery = useSuppliers();
  const createPurchase = useCreatePurchase();

  const [supplierId, setSupplierId] = useState<number | "">("");
  const [documentType, setDocumentType] = useState<"Factura" | "Boleta" | "Guía" | "Otro">("Factura");
  const [documentNumber, setDocumentNumber] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transferencia");
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [created, setCreated] = useState<Purchase | null>(null);

  const [from, setFrom] = useState(daysAgoInput(29));
  const [to, setTo] = useState(todayInput());
  const [search, setSearch] = useState("");
  const purchasesQuery = usePurchases({ from, to, search: search || undefined });
  const [detail, setDetail] = useState<Purchase | null>(null);

  const productsById = useMemo(
    () => new Map((productsQuery.data?.data ?? []).map((product) => [product.id, product])),
    [productsQuery.data],
  );

  const totals = useMemo(() => {
    const subtotal = lines.reduce((acc, line) => acc + line.quantity * line.unitCost, 0);
    const igv = subtotal * 0.18;
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      igv: Math.round(igv * 100) / 100,
      total: Math.round((subtotal + igv) * 100) / 100,
    };
  }, [lines]);

  const canBuy = can("admin", "almacenero");

  function updateLine(key: number, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  async function submit() {
    if (!supplierId) {
      toast.error("Selecciona un proveedor");
      return;
    }
    const items = lines
      .filter((line) => line.productId !== "" && line.quantity > 0)
      .map((line) => ({
        productId: Number(line.productId),
        quantity: line.quantity,
        unitCost: line.unitCost,
      }));

    if (items.length === 0) {
      toast.error("Agrega al menos un producto con cantidad válida");
      return;
    }

    try {
      const purchase = await createPurchase.mutateAsync({
        supplierId,
        documentType,
        documentNumber: documentNumber.trim() || undefined,
        method,
        items,
      });
      toast.success(`Compra ${purchase.number} registrada`, `Total: ${money(purchase.total)}`);
      setCreated(purchase);
      setLines([newLine()]);
      setDocumentNumber("");
    } catch (error) {
      toast.error("No se pudo registrar la compra", error instanceof Error ? error.message : undefined);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Compras"
        description="Ingresa mercadería, recalcula el costo promedio ponderado y registra el egreso de caja."
        actions={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "nueva", label: "Nueva compra", icon: <Truck className="h-3.5 w-3.5" /> },
              { value: "historial", label: "Historial" },
            ]}
          />
        }
      />

      {tab === "nueva" ? (
        <Card>
          <CardHeader title="Datos del documento" description="Proveedor, comprobante y medio de pago" />
          <CardBody className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Proveedor" className="sm:col-span-2">
                <Select
                  value={supplierId}
                  onChange={(event) => setSupplierId(event.target.value ? Number(event.target.value) : "")}
                  disabled={!canBuy}
                >
                  <option value="">Selecciona un proveedor</option>
                  {(suppliersQuery.data ?? []).map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name} · {supplier.ruc}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tipo de documento">
                <Select
                  value={documentType}
                  onChange={(event) => setDocumentType(event.target.value as typeof documentType)}
                  disabled={!canBuy}
                >
                  {["Factura", "Boleta", "Guía", "Otro"].map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Número" hint="opcional">
                <Input
                  value={documentNumber}
                  onChange={(event) => setDocumentNumber(event.target.value)}
                  placeholder="F001-000123"
                  disabled={!canBuy}
                />
              </Field>
              <Field label="Medio de pago">
                <Select
                  value={method}
                  onChange={(event) => setMethod(event.target.value as PaymentMethod)}
                  disabled={!canBuy}
                >
                  {Object.entries(METHOD_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="rounded-lg border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                <p className="text-xs font-semibold text-slate-700">Productos a ingresar</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLines((current) => [...current, newLine()])}
                  disabled={!canBuy}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Agregar línea
                </Button>
              </div>

              <div className="divide-y divide-slate-100">
                {lines.map((line) => {
                  const product = line.productId ? productsById.get(Number(line.productId)) : undefined;
                  return (
                    <div key={line.key} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_100px_130px_120px_40px]">
                      <Select
                        value={line.productId}
                        onChange={(event) => {
                          const productId = event.target.value ? Number(event.target.value) : "";
                          const selected = productId ? productsById.get(Number(productId)) : undefined;
                          updateLine(line.key, {
                            productId,
                            unitCost: selected ? Number(selected.cost) || Math.round(selected.price * 0.7 * 100) / 100 : line.unitCost,
                          });
                        }}
                        disabled={!canBuy}
                      >
                        <option value="">Selecciona producto</option>
                        {(productsQuery.data?.data ?? []).map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.sku} · {item.name}
                          </option>
                        ))}
                      </Select>
                      <Input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(event) => updateLine(line.key, { quantity: Number(event.target.value) || 0 })}
                        placeholder="Cant."
                        disabled={!canBuy}
                      />
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unitCost}
                        onChange={(event) => updateLine(line.key, { unitCost: Number(event.target.value) || 0 })}
                        placeholder="Costo unit."
                        disabled={!canBuy}
                      />
                      <div className="flex items-center justify-end gap-2 text-xs text-slate-600">
                        {money(line.quantity * line.unitCost)}
                      </div>
                      <button
                        type="button"
                        onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                        className="flex items-center justify-center rounded text-slate-400 hover:text-rose-600"
                        aria-label="Quitar línea"
                        disabled={!canBuy}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      {product ? (
                        <p className="text-[11px] text-slate-400 sm:col-span-5">
                          Stock actual: {product.stock} {product.unit} · costo promedio {money(product.cost)}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col items-end gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-slate-500">
                El costo promedio ponderado se recalcula automáticamente al registrar la compra.
              </p>
              <div className="flex items-center gap-4">
                <div className="text-right text-xs text-slate-600">
                  <p>Subtotal {money(totals.subtotal)}</p>
                  <p>IGV {money(totals.igv)}</p>
                  <p className="text-sm font-semibold text-slate-900">Total {money(totals.total)}</p>
                </div>
                <Button onClick={submit} loading={createPurchase.isPending} disabled={!canBuy}>
                  <CheckCircle2 className="h-4 w-4" />
                  Registrar compra
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Historial de compras"
            description="Comprobantes de compra registrados"
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-9 w-[140px]" />
                <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-9 w-[140px]" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Proveedor o documento"
                  className="h-9 w-[200px]"
                />
              </div>
            }
          />
          <CardBody className="px-0 py-0">
            {purchasesQuery.isLoading ? (
              <Spinner label="Cargando compras…" />
            ) : (purchasesQuery.data?.length ?? 0) === 0 ? (
              <EmptyState icon={<Truck className="h-5 w-5" />} title="No hay compras en el rango" />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Compra</TH>
                    <TH>Fecha</TH>
                    <TH>Proveedor</TH>
                    <TH>Documento</TH>
                    <TH className="text-right">Ítems</TH>
                    <TH className="text-right">Total</TH>
                    <TH>Estado</TH>
                  </TR>
                </THead>
                <TBody>
                  {purchasesQuery.data?.map((purchase) => (
                    <TR key={purchase.id} onClick={() => setDetail(purchase)}>
                      <TD className="font-mono text-[11px] text-slate-700">{purchase.number ?? "—"}</TD>
                      <TD className="whitespace-nowrap text-[11px] text-slate-500">
                        {dateTime(purchase.createdAt)}
                      </TD>
                      <TD>
                        <p className="text-xs text-slate-800">{purchase.supplierName}</p>
                        <p className="text-[11px] text-slate-400">{purchase.supplierRuc}</p>
                      </TD>
                      <TD className="text-xs text-slate-600">
                        {purchase.documentType} {purchase.documentNumber ?? ""}
                      </TD>
                      <TD className="text-right text-xs">{purchase.items.length}</TD>
                      <TD className="text-right text-xs font-semibold text-slate-900">
                        {money(purchase.total)}
                      </TD>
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
          </CardBody>
        </Card>
      )}

      <Modal
        open={Boolean(created)}
        onClose={() => setCreated(null)}
        title={`Compra ${created?.number ?? ""} registrada`}
        description="El stock y el costo promedio fueron actualizados."
        footer={
          <Button variant="outline" onClick={() => setCreated(null)}>
            Cerrar
          </Button>
        }
      >
        {created ? <PurchaseDetail purchase={created} /> : null}
      </Modal>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Compra ${detail?.number ?? ""}`}
        description={detail ? `${detail.supplierName} · ${date(detail.createdAt)}` : undefined}
      >
        {detail ? <PurchaseDetail purchase={detail} /> : null}
      </Modal>
    </div>
  );
}

function PurchaseDetail({ purchase }: { purchase: Purchase }) {
  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-4">
        <div>
          <p className="text-[11px] uppercase text-slate-500">Proveedor</p>
          <p className="font-medium text-slate-900">{purchase.supplierName}</p>
          <p className="text-[11px] text-slate-500">RUC {purchase.supplierRuc}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase text-slate-500">Documento</p>
          <p className="font-medium text-slate-900">
            {purchase.documentType} {purchase.documentNumber ?? ""}
          </p>
        </div>
        <div>
          <p className="text-[11px] uppercase text-slate-500">Pago</p>
          <p className="font-medium text-slate-900">{METHOD_LABELS[purchase.method] ?? purchase.method}</p>
        </div>
        <div>
          <p className="text-[11px] uppercase text-slate-500">Registrado por</p>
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
                <p className="text-xs text-slate-800">{item.name}</p>
                <p className="font-mono text-[10px] text-slate-400">{item.sku}</p>
              </TD>
              <TD className="text-right text-xs">{item.quantity}</TD>
              <TD className="text-right text-xs">{money(item.unitCost)}</TD>
              <TD className="text-right text-xs font-medium">{money(item.lineSubtotal)}</TD>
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
