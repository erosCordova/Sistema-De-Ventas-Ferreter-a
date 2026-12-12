"use client";

import { useMemo, useState } from "react";
import { Boxes } from "lucide-react";
import { useKardex, useProducts } from "@/lib/hooks";
import { daysAgoInput, dateTime, integer, money, todayInput } from "@/lib/format";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  PageHeader,
  Spinner,
  StatCard,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { kardexPdf } from "@/lib/report-pdfs";
import { ProductSearch } from "@/components/product-search";

export default function KardexPage() {
  const productsQuery = useProducts({});
  const [productId, setProductId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const value = Number(new URLSearchParams(window.location.search).get("product"));
    return Number.isInteger(value) && value > 0 ? value : null;
  });
  const [from, setFrom] = useState(daysAgoInput(59));
  const [to, setTo] = useState(todayInput());

  const products = productsQuery.data?.data ?? [];
  // Sin selección explícita se usa el primer producto del catálogo.
  const selectedId = productId ?? products[0]?.id ?? null;
  const kardexQuery = useKardex(selectedId, { from, to });
  const detail = kardexQuery.data;
  const movementSummary = useMemo(() => {
    if (!detail) return { entries: 0, exits: 0 };
    return { entries: detail.totals.entries, exits: detail.totals.exits };
  }, [detail]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Kardex"
        description="Ficha de almacén por producto: entradas, salidas, saldo y valorización."
        actions={
          <>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-9 w-[140px]" />
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-9 w-[140px]" />
            <PdfButton
              filename={`kardex_${detail?.product.sku ?? "producto"}_${from}_a_${to}.pdf`}
              disabled={!detail}
              build={() => kardexPdf(detail!, from, to)}
            />
          </>
        }
      />

      <Card>
        <CardBody>
          <ProductSearch
            id="kardex-producto"
            label="Producto"
            products={products}
            selected={products.find((product) => product.id === selectedId)}
            onPick={(product) => setProductId(product.id)}
          />
          <p className="mt-2 text-sm text-slate-500">El saldo se reconstruye desde los movimientos registrados.</p>
        </CardBody>
      </Card>

      {kardexQuery.isLoading ? (
        <Spinner label="Cargando Kardex…" />
      ) : kardexQuery.error ? (
        <Card>
          <EmptyState
            title="No se pudo cargar el Kardex"
            description={kardexQuery.error instanceof Error ? kardexQuery.error.message : undefined}
          />
        </Card>
      ) : detail ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Saldo inicial"
              value={integer(detail.totals.initialBalance)}
              hint="Unidades al inicio del rango"
              icon={<Boxes className="h-4 w-4" />}
              tone="slate"
            />
            <StatCard label="Entradas" value={integer(movementSummary.entries)} tone="emerald" hint="Compras y devoluciones" />
            <StatCard label="Salidas" value={integer(movementSummary.exits)} tone="rose" hint="Ventas y ajustes" />
            <StatCard
              label="Saldo final"
              value={`${integer(detail.totals.finalBalance)} ${detail.product.unit}`}
              hint={`Stock actual: ${detail.product.stock} · corte histórico`}
              tone="indigo"
            />
            <StatCard
              label="Valorización"
              value={money(detail.totals.stockValue)}
              hint={`Costo promedio ${money(detail.product.cost)}`}
              tone="amber"
            />
          </div>

          <Card>
            <CardHeader
              title={`${detail.product.sku} · ${detail.product.name}`}
              description={`${detail.product.category} · precio ${money(detail.product.price)} · mínimo ${detail.product.minStock}`}
              icon={<Boxes className="h-4 w-4" />}
            />
            <CardBody className="px-0 py-0">
              {detail.movements.length === 0 ? (
                <EmptyState title="Sin movimientos en el rango" description="Prueba ampliar las fechas." />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Fecha</TH>
                      <TH>Tipo</TH>
                      <TH>Motivo</TH>
                      <TH className="text-right">Cant.</TH>
                      <TH className="text-right">Costo unit.</TH>
                      <TH className="text-right">Valor saldo</TH>
                      <TH className="text-right">Saldo</TH>
                      <TH>Usuario</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {detail.movements.map((movement) => (
                      <TR key={movement.id}>
                        <TD className="whitespace-nowrap text-xs text-slate-500">
                          {dateTime(movement.createdAt)}
                        </TD>
                        <TD>
                          <Badge
                            tone={
                              movement.quantity > 0
                                ? "success"
                                : movement.referenceType === "ajuste"
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {movement.quantity > 0 ? "Entrada" : "Salida"}
                          </Badge>
                        </TD>
                        <TD className="max-w-[280px] truncate text-xs text-slate-700">{movement.reason}</TD>
                        <TD className="text-right">
                          <span
                            className={
                              movement.quantity > 0
                                ? "text-xs font-semibold text-emerald-600"
                                : "text-xs font-semibold text-rose-600"
                            }
                          >
                            {movement.quantity > 0 ? "+" : ""}
                            {movement.quantity}
                          </span>
                        </TD>
                        <TD className="text-right text-xs text-slate-600">{money(movement.unitCost)}</TD>
                        <TD className="text-right text-xs text-slate-600">{money(movement.totalValue)}</TD>
                        <TD className="text-right text-xs font-medium text-slate-900">{movement.balance}</TD>
                        <TD className="text-xs text-slate-600">{movement.userName}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </CardBody>
          </Card>
        </>
      ) : null}
    </div>
  );
}
