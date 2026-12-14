"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, buildQuery } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { METHOD_LABELS, date, daysAgoInput, integer, money, todayInput } from "@/lib/format";
import type { Report } from "@/lib/types";
import { Button, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Spinner, TBody, TD, TH, THead, TR, Table, cn } from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { salesReportPdf } from "@/lib/report-pdfs";

const PRESETS = [
  { label: "Hoy", from: () => todayInput() },
  { label: "7 días", from: () => daysAgoInput(6) },
  { label: "30 días", from: () => daysAgoInput(29) },
  { label: "Este mes", from: () => `${todayInput().slice(0, 7)}-01` },
];

export default function ReportsPage() {
  const [from, setFrom] = useState(() => daysAgoInput(29));
  const [to, setTo] = useState(() => todayInput());
  const query = useQuery({
    queryKey: ["report", from, to],
    queryFn: () => api.get<Report>(`/api/reports${buildQuery({ from, to })}`),
    placeholderData: keepPreviousData,
  });
  const report = query.data;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reportes"
        description="Cuánto vendiste, cómo te pagaron y qué sale más."
        actions={
          <>
            <Button variant="ghost" disabled={!report || report.sales.length === 0} onClick={() => report && exportSales(report)}>
              Descargar para Excel
            </Button>
            <PdfButton
              variant="secondary"
              filename={`reporte-de-ventas_${from}_a_${to}.pdf`}
              disabled={!report || query.isPlaceholderData}
              build={() => salesReportPdf(report!)}
            />
          </>
        }
      />

      <Card>
        <CardBody className="flex flex-wrap items-end gap-3">
          <Field label="Desde">
            <Input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="Hasta">
            <Input type="date" value={to} min={from} max={todayInput()} onChange={(event) => setTo(event.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((preset) => {
              const active = from === preset.from() && to === todayInput();
              return (
                <Button
                  key={preset.label}
                  variant={active ? "secondary" : "ghost"}
                  aria-pressed={active}
                  onClick={() => {
                    setFrom(preset.from());
                    setTo(todayInput());
                  }}
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {query.isError ? (
        <Card>
          <EmptyState title="No se pudo armar el reporte" description={query.error.message} />
        </Card>
      ) : !report ? (
        <Card>
          <Spinner label="Sumando ventas…" />
        </Card>
      ) : (
        <ReportBody report={report} />
      )}
    </div>
  );
}

function ReportBody({ report }: { report: Report }) {
  const { summary } = report;
  if (report.sales.length === 0) {
    return (
      <Card>
        <EmptyState title="Sin ventas en este periodo" description="Cambia las fechas o registra una venta en la caja." />
      </Card>
    );
  }
  const maxMethod = Math.max(1, ...report.byMethod.map((row) => row.total));

  return (
    <>
      <Card className="grid gap-x-6 gap-y-5 p-5 sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <p className="text-sm text-slate-500">Vendido, con IGV</p>
          <p className="font-display text-[2.9rem] font-bold leading-none">{money(summary.net)}</p>
          <p className="mt-1 text-sm text-slate-500">
            Caja {money(summary.counterTotal)}, tienda en línea {money(summary.onlineTotal)}
          </p>
        </div>
        <Stat label="Ventas" value={integer(summary.salesCount)} note={`Ticket promedio ${money(summary.ticket)}`} />
        <Stat label="Ganancia estimada" value={money(summary.profit)} note="Venta menos costo, sin IGV" />
        <Stat label="IGV de las ventas" value={money(summary.igv)} note={`Devuelto ${money(summary.refunded)}`} />
      </Card>

      {summary.unitsWithoutCost > 0 ? (
        <p role="status" className="rounded-lg bg-huincha-100 px-4 py-3 text-sm text-amber-900">
          {integer(summary.unitsWithoutCost)} unidades se vendieron sin costo registrado, así que la ganancia sale más alta de lo real.
          Registra sus compras en Inventario y compras.
        </p>
      ) : null}
      {summary.deliveryFees > 0 ? (
        <p className="text-sm text-slate-500">Además cobraste {money(summary.deliveryFees)} de delivery, que no está en el total vendido.</p>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title={report.grouping === "dia" ? "Vendido por día" : "Vendido por mes"} />
          <CardBody>
            <SalesChart key={`${report.from}-${report.to}`} report={report} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Por medio de pago" />
          <CardBody className="space-y-4">
            {report.byMethod.map((row) => (
              <div key={row.method}>
                <div className="flex justify-between gap-3 text-sm">
                  <span>{METHOD_LABELS[row.method] ?? row.method}</span>
                  <span className="font-semibold">{money(row.total)}</span>
                </div>
                <div aria-hidden className="mt-1 h-2">
                  <div className="h-full rounded-r bg-huincha-400" style={{ width: `${Math.max(1, (row.total / maxMethod) * 100)}%` }} />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{row.count} {row.count === 1 ? "venta" : "ventas"}</p>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Lo que más se vende" />
        <Table>
          <THead>
            <TR>
              <TH>Producto</TH>
              <TH className="text-right">Unidades</TH>
              <TH className="text-right">Vendido</TH>
              <TH className="hidden text-right sm:table-cell">Ganancia</TH>
            </TR>
          </THead>
          <TBody>
            {report.topProducts.map((product) => (
              <TR key={product.productId}>
                <TD className="sm:min-w-56">
                  <p>{product.name}</p>
                  <p className="text-xs text-slate-500">{product.sku}</p>
                </TD>
                <TD className="text-right">{integer(product.units)}</TD>
                <TD className="whitespace-nowrap text-right font-semibold">{money(product.total)}</TD>
                <TD className="hidden whitespace-nowrap text-right sm:table-cell">{money(product.profit)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <p className="text-sm text-slate-500">{label}</p>
      <p className="font-display text-3xl font-bold leading-tight">{value}</p>
      <p className="text-sm text-slate-500">{note}</p>
    </div>
  );
}

const monthName = new Intl.DateTimeFormat("es-PE", { month: "short", year: "2-digit", timeZone: "UTC" });

function shortLabel(key: string): string {
  if (key.length === 7) return monthName.format(new Date(`${key}-01T00:00:00Z`));
  return `${key.slice(8, 10)}/${key.slice(5, 7)}`;
}

/** Una sola serie: barras de un color; el detalle sale al pasar el cursor, tocar o usar el teclado. */
function SalesChart({ report }: { report: Report }) {
  const [active, setActive] = useState<number | null>(null);
  const { series } = report;
  const max = Math.max(1, ...series.map((point) => point.total));
  const step = Math.max(1, Math.ceil(series.length / 6));
  const best = series.reduce((top, point, index) => (point.total > series[top].total ? index : top), 0);
  const shown = series[active ?? best];
  const fullLabel = (key: string) => (key.length === 7 ? shortLabel(key) : date(key));

  return (
    <div onMouseLeave={() => setActive(null)}>
      <p className="mb-2 text-sm text-slate-500" aria-live="polite">
        {active === null ? "Mejor marca: " : ""}
        <span className="font-semibold text-slate-900">{fullLabel(shown.key)}</span>, {money(shown.total)} en {shown.count}{" "}
        {shown.count === 1 ? "venta" : "ventas"}
      </p>
      <div className="flex h-48 items-end gap-0.5 border-b border-slate-300">
        {series.map((point, index) => (
          <button
            type="button"
            key={point.key}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
            aria-label={`${fullLabel(point.key)}: ${money(point.total)}`}
            onMouseEnter={() => setActive(index)}
            onFocus={() => setActive(index)}
            onClick={() => setActive(index)}
          >
            <span
              className={cn("mx-auto w-full max-w-10 rounded-t", index === (active ?? best) ? "bg-huincha-400" : "bg-slate-400")}
              style={{ height: point.total > 0 ? `${Math.max(2, (point.total / max) * 100)}%` : 0 }}
            />
          </button>
        ))}
      </div>
      <div aria-hidden className="flex gap-0.5 overflow-hidden pt-1 text-xs text-slate-500">
        {series.map((point, index) => (
          <span key={point.key} className="min-w-0 flex-1 whitespace-nowrap">
            {index % step === 0 ? shortLabel(point.key) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function exportSales(report: Report): void {
  downloadCsv(`ventas_${report.from}_a_${report.to}.csv`, [
    ["Nota de venta", "Fecha", "Cliente", "DNI o RUC", "Medio de pago", "Canal", "Estado", "Subtotal", "IGV", "Total", "Devuelto"],
    ...report.sales.map((sale) => [
      sale.number,
      date(sale.createdAt),
      sale.customerName,
      sale.customerDoc ?? "",
      METHOD_LABELS[sale.method] ?? sale.method,
      sale.channel === "linea" ? "Tienda en línea" : "Caja",
      sale.status === "anulada" ? "Anulada" : "Completada",
      sale.subtotal,
      sale.igv,
      sale.total,
      sale.refunded,
    ]),
  ]);
}
