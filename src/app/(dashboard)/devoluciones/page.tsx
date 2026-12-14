"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, CheckCircle2, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCreateReturn, usePurchases, useReturns, useSales } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { daysAgoInput, dateTime, money, METHOD_LABELS, todayInput } from "@/lib/format";
import type { BusinessReturn, PaymentMethod } from "@/lib/types";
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
import { PdfButton } from "@/components/pdf-button";
import { returnsPdf } from "@/lib/report-pdfs";

type Draft = { productId: number; name: string; sku: string; max: number; quantity: number };

export default function DevolucionesPage() {
  const toast = useToast();
  const { can } = useAuth();
  const canReturnSales = can("admin", "vendedor");
  const canReturnPurchases = can("admin", "almacenero");
  const [tab, setTab] = useState<"nueva" | "historial">("nueva");

  const [type, setType] = useState<"venta" | "compra">(canReturnSales ? "venta" : "compra");
  const [from, setFrom] = useState(daysAgoInput(29));
  const [to, setTo] = useState(todayInput());
  const [referenceId, setReferenceId] = useState<number | "">("");
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const [draft, setDraft] = useState<Draft[]>([]);

  const salesQuery = useSales({ from, to, status: "completada" });
  const purchasesQuery = usePurchases({ from, to, status: "registrada" });
  const returnsQuery = useReturns({});
  const createReturn = useCreateReturn();

  const documents = useMemo(() => {
    if (type === "venta") {
      return (salesQuery.data ?? []).map((sale) => ({
        id: sale.id,
        label: `${sale.number ?? `#${sale.id}`} · ${sale.customerName} · ${money(sale.total)}`,
        items: sale.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          sku: item.sku,
          max: item.quantity,
        })),
      }));
    }
    return (purchasesQuery.data ?? []).map((purchase) => ({
      id: purchase.id,
      label: `${purchase.number ?? `#${purchase.id}`} · ${purchase.supplierName} · ${money(purchase.total)}`,
      items: purchase.items.map((item) => ({
        productId: item.productId,
        name: item.name,
        sku: item.sku,
        max: item.quantity,
      })),
    }));
  }, [type, salesQuery.data, purchasesQuery.data]);

  function selectDocument(value: string) {
    const id = value ? Number(value) : "";
    setReferenceId(id);
    const document = documents.find((item) => item.id === id);
    setDraft(
      document
        ? document.items.map((item) => ({ ...item, quantity: 0 }))
        : [],
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!referenceId) {
      toast.error("Selecciona el documento a revertir");
      return;
    }
    const items = draft.filter((line) => line.quantity > 0);
    if (items.length === 0) {
      toast.error("Indica las cantidades a devolver");
      return;
    }
    if (reason.trim().length < 4) {
      toast.error("Describe el motivo de la devolución");
      return;
    }

    try {
      const result = await createReturn.mutateAsync({
        type,
        referenceId,
        reason: reason.trim(),
        method,
        items: items.map((line) => ({ productId: line.productId, quantity: line.quantity })),
      });
      toast.success(`Devolución ${result.number} registrada`, `Total revertido: ${money(result.total)}`);
      setReferenceId("");
      setDraft([]);
      setReason("");
    } catch (error) {
      toast.error("No se pudo registrar", error instanceof Error ? error.message : undefined);
    }
  }

  const [detail, setDetail] = useState<BusinessReturn | null>(null);
  const loadingDocs = type === "venta" ? salesQuery.isLoading : purchasesQuery.isLoading;
  const totalDraft = draft.reduce((acc, line) => acc + line.quantity, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Devoluciones"
        description="Revierte ventas o compras con trazabilidad completa en stock, Kardex y caja."
        actions={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "nueva", label: "Nueva devolución", icon: <RotateCcw className="h-3.5 w-3.5" /> },
              { value: "historial", label: "Historial" },
            ]}
          />
        }
      />

      {tab === "nueva" ? (
        <Card>
          <CardHeader
            title="Registrar reversa"
            description="Selecciona el comprobante y las cantidades a devolver"
            icon={<ArrowLeftRight className="h-4 w-4" />}
          />
          <CardBody>
            <form onSubmit={submit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Tipo">
                  <Select
                    value={type}
                    onChange={(event) => {
                      setType(event.target.value as "venta" | "compra");
                      setReferenceId("");
                      setDraft([]);
                    }}
                  >
                    {canReturnSales ? <option value="venta">Devolución de venta</option> : null}
                    {canReturnPurchases ? <option value="compra">Devolución a proveedor</option> : null}
                  </Select>
                </Field>
                <Field label="Desde">
                  <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
                </Field>
                <Field label="Hasta">
                  <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
                </Field>
                <Field label="Medio de reembolso">
                  <Select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
                    {Object.entries(METHOD_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field label={type === "venta" ? "Venta a devolver" : "Compra a devolver"}>
                <Select value={referenceId} onChange={(event) => selectDocument(event.target.value)}>
                  <option value="">Selecciona un documento</option>
                  {documents.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.label}
                    </option>
                  ))}
                </Select>
              </Field>

              {loadingDocs ? (
                <Spinner label="Buscando documentos…" />
              ) : referenceId && draft.length > 0 ? (
                <div className="rounded-lg border border-slate-200">
                  <div className="border-b border-slate-100 px-4 py-2.5">
                    <p className="text-xs font-semibold text-slate-700">Productos del documento</p>
                    <p className="text-xs text-slate-500">
                      Indica cuántas unidades se devuelven (0 = no se devuelve).
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {draft.map((line, index) => (
                      <div key={line.productId} className="flex items-center gap-3 px-4 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs text-slate-800">{line.name}</p>
                          <p className="text-xs text-slate-400">
                            {line.sku} · máximo {line.max}
                          </p>
                        </div>
                        <Input
                          type="number"
                          min={0}
                          max={line.max}
                          value={line.quantity}
                          onChange={(event) => {
                            const quantity = Math.max(
                              0,
                              Math.min(line.max, Number(event.target.value) || 0),
                            );
                            setDraft((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? { ...item, quantity } : item,
                              ),
                            );
                          }}
                          className="h-9 w-24 text-center"
                        />
                        <span className="w-24 text-right text-xs font-medium text-slate-700">
                          {line.quantity > 0
                            ? money(
                                line.quantity *
                                  (type === "venta"
                                    ? (salesQuery.data ?? []).find((sale) => sale.id === referenceId)
                                        ?.items.find((item) => item.productId === line.productId)
                                        ?.unitPrice ?? 0
                                    : (purchasesQuery.data ?? []).find(
                                        (purchase) => purchase.id === referenceId,
                                      )?.items.find((item) => item.productId === line.productId)
                                        ?.unitCost ?? 0),
                              )
                            : "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <Field label="Motivo">
                <Input
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Producto defectuoso, error de despacho…"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Unidades a devolver: <span className="font-semibold text-slate-800">{totalDraft}</span>
                </p>
                <Button type="submit" loading={createReturn.isPending}>
                  <CheckCircle2 className="h-4 w-4" />
                  Registrar devolución
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardHeader
            title="Historial de devoluciones"
            description="Reversas registradas con su traza"
            actions={
              <PdfButton
                filename="devoluciones.pdf"
                disabled={(returnsQuery.data?.length ?? 0) === 0}
                build={async () => returnsPdf(await api.get<BusinessReturn[]>("/api/returns?limit=5000"))}
              />
            }
          />
          <CardBody className="px-0 py-0">
            {returnsQuery.isLoading ? (
              <Spinner label="Cargando devoluciones…" />
            ) : (returnsQuery.data?.length ?? 0) === 0 ? (
              <EmptyState icon={<RotateCcw className="h-5 w-5" />} title="Sin devoluciones registradas" />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Devolución</TH>
                    <TH>Tipo</TH>
                    <TH>Referencia</TH>
                    <TH>Motivo</TH>
                    <TH>Registró</TH>
                    <TH className="text-right">Total</TH>
                    <TH>Fecha</TH>
                  </TR>
                </THead>
                <TBody>
                  {returnsQuery.data?.map((item) => (
                    <TR key={item.id} onClick={() => setDetail(item)}>
                      <TD className="text-xs text-slate-700">{item.number ?? "—"}</TD>
                      <TD>
                        <Badge tone={item.type === "venta" ? "info" : "violet"}>
                          {item.type === "venta" ? "Venta" : "Compra"}
                        </Badge>
                      </TD>
                      <TD className="text-xs text-slate-600">
                        {item.type === "venta" ? "Venta" : "Compra"} #{item.referenceId}
                      </TD>
                      <TD className="max-w-[240px] truncate text-xs text-slate-600">{item.reason}</TD>
                      <TD className="text-xs text-slate-600">{item.userName}</TD>
                      <TD className="text-right text-xs font-semibold text-slate-900">{money(item.total)}</TD>
                      <TD className="whitespace-nowrap text-xs text-slate-500">
                        {dateTime(item.createdAt)}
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
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Devolución ${detail?.number ?? ""}`}
        description={detail ? `${detail.userName} · ${dateTime(detail.createdAt)}` : undefined}
      >
        {detail ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-600">
                <span className="font-medium text-slate-900">Motivo:</span> {detail.reason}
              </p>
              <p className="mt-1 text-slate-600">
                <span className="font-medium text-slate-900">Documento revertido:</span>{" "}
                {detail.type} #{detail.referenceId}
              </p>
            </div>
            <Table>
              <THead>
                <TR>
                  <TH>Producto</TH>
                  <TH className="text-right">Cant.</TH>
                  <TH className="text-right">Importe</TH>
                </TR>
              </THead>
              <TBody>
                {detail.items.map((item) => (
                  <TR key={item.id}>
                    <TD>
                      <p className="text-xs text-slate-800">{item.name}</p>
                      <p className="text-xs text-slate-400">{item.sku}</p>
                    </TD>
                    <TD className="text-right text-xs">{item.quantity}</TD>
                    <TD className="text-right text-xs font-medium">{money(item.lineSubtotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <p className="text-right text-sm font-semibold text-slate-900">
              Total: {money(detail.total)}
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
