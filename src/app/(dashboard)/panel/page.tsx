"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useDashboard } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { date, money } from "@/lib/format";
import type { AdminOrder } from "@/lib/store-types";
import { PAYMENT_LABELS } from "@/core/store";
import { Button, Card, CardHeader, EmptyState, Modal, Spinner, TBody, TD, TH, THead, TR, Table, cn } from "@/components/ui";

const weekday = new Intl.DateTimeFormat("es-PE", { weekday: "short", timeZone: "UTC" });

export default function PanelPage() {
  const { can } = useAuth();
  const dashboard = useDashboard();
  const data = dashboard.data;

  if (dashboard.isLoading) return <Spinner label="Cargando el resumen…" />;
  if (!data) {
    return (
      <Card>
        <EmptyState
          title="No se pudo cargar el resumen"
          description={dashboard.error?.message}
          action={<Button onClick={() => dashboard.refetch()}>Reintentar</Button>}
        />
      </Card>
    );
  }

  const { today } = data;
  const inStore = Math.max(0, today.salesCount - today.onlineCount);
  const max = Math.max(1, ...data.series.map((day) => day.total));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="display-title text-[clamp(1.8rem,4.2vw,3.1rem)]">Hoy en la tienda</h1>
        <p className="text-slate-500">{date(today.date)}</p>
      </div>

      <Card className="grid gap-x-6 gap-y-5 p-5 sm:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <p className="text-sm text-slate-500">Ventas de hoy</p>
          <p className="font-display text-[2.9rem] font-bold leading-none">{money(today.salesTotal)}</p>
          <p className="mt-1 text-sm font-semibold text-emerald-600">
            {today.salesCount} {today.salesCount === 1 ? "venta" : "ventas"}: {inStore} en caja, {today.onlineCount} por la tienda en línea
          </p>
        </div>
        <Kpi label="Ganancia estimada" value={money(today.profit)} note="Precio de venta menos costo, sin IGV" />
        <Kpi label="Pedidos por preparar" value={String(data.ordersToPrepare)} href="/pedidos?grupo=curso" />
        <Kpi label="Bajo el stock mínimo" value={String(data.inventory.lowStockCount)} alert={data.inventory.lowStockCount > 0} href="/compras" />
      </Card>

      {can("admin", "vendedor") ? <PendingPayments /> : null}

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card className="p-5">
          <h2 className="text-base font-bold uppercase tracking-wide">Ventas de los últimos 7 días (S/)</h2>
          <ul className="mt-4 flex h-56 items-end gap-2 sm:gap-4">
            {data.series.map((day, index) => {
              const isToday = index === data.series.length - 1;
              const [dd, mm] = day.label.split("/");
              const name = weekday.format(new Date(Date.UTC(Number(today.date.slice(0, 4)), Number(mm) - 1, Number(dd))));
              return (
                <li key={day.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-xs font-semibold">{Math.round(day.total).toLocaleString("es-PE")}</span>
                  <span
                    aria-hidden
                    className={cn("w-full max-w-16 rounded-t-md", isToday ? "bg-huincha-400" : "bg-slate-400")}
                    style={{ height: `${Math.max(2, (day.total / max) * 75)}%` }}
                  />
                  <span className="text-xs capitalize text-slate-500">{isToday ? "Hoy" : name}</span>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Por reponer" />
          {data.lowStock.length === 0 ? (
            <EmptyState title="Todo en orden" description="Ningún producto está en su stock mínimo." />
          ) : (
            <div className="px-5 pb-5">
              <ul className="divide-y divide-slate-200">
                {data.lowStock.slice(0, 5).map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0 truncate">{product.name}</span>
                    <span className="shrink-0 text-sm font-semibold text-rose-600">
                      quedan {product.stock} de {product.minStock}
                    </span>
                  </li>
                ))}
              </ul>
              {can("admin", "almacenero") ? (
                <Link
                  href={`/compras?reponer=${data.lowStock.map((product) => product.id).join(",")}`}
                  className="mt-3 flex min-h-11 items-center justify-center rounded-full bg-acero-700 px-4 text-xs font-bold uppercase tracking-[0.1em] text-white hover:bg-acero-600"
                >
                  Crear orden de compra
                </Link>
              ) : null}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Kpi({ label, value, note, alert, href }: { label: string; value: string; note?: string; alert?: boolean; href?: string }) {
  const body = (
    <>
      <p className="micro-label text-slate-500">{label}</p>
      <p className={cn("mt-1 font-display text-[2rem] font-bold leading-tight", alert && "text-rose-600")}>{value}</p>
      {note ? <p className="text-xs text-slate-500">{note}</p> : null}
    </>
  );
  return href ? (
    <Link href={href} className="rounded-lg hover:bg-slate-50">
      {body}
    </Link>
  ) : (
    <div>{body}</div>
  );
}

/** Pedidos nuevos: se confirman cuando el abono se ve en la cuenta. */
function PendingPayments() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [viewing, setViewing] = useState<AdminOrder | null>(null);
  const [rejecting, setRejecting] = useState<AdminOrder | null>(null);

  const query = useQuery({
    queryKey: ["orders", "nuevos"],
    queryFn: () => api.get<AdminOrder[]>("/api/orders?status=nuevo"),
    refetchInterval: 30_000,
  });
  const orders = query.data ?? [];

  const act = useMutation({
    mutationFn: ({ order, action }: { order: AdminOrder; action: "confirmar" | "cancelar" }) =>
      api.patch(`/api/orders/${order.id}`, {
        action,
        reason: action === "cancelar" ? "No pudimos verificar el pago" : "",
      }),
    onSuccess: async (_data, { order, action }) => {
      toast.success(`Pedido ${order.number} ${action === "confirmar" ? "confirmado" : "rechazado"}`);
      setRejecting(null);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error("No se pudo actualizar el pedido", error.message),
  });

  return (
    <Card>
      <CardHeader
        title="Pagos por verificar"
        description="Confirma solo después de ver el abono en tu cuenta. Una captura se puede falsificar."
        actions={
          <Link href="/pedidos" className="text-sm font-semibold text-acero-700 underline">
            Ver todos los pedidos
          </Link>
        }
      />
      {orders.length === 0 ? (
        <p className="px-5 py-6 text-slate-500">No hay pedidos nuevos.</p>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Pedido</TH>
              <TH>Cliente</TH>
              <TH>Pago</TH>
              <TH className="text-right">Total</TH>
              <TH>Constancia</TH>
              <TH className="text-right">Acción</TH>
            </TR>
          </THead>
          <TBody>
            {orders.slice(0, 6).map((order) => (
              <TR key={order.id}>
                <TD className="whitespace-nowrap font-semibold">{order.number}</TD>
                <TD>{order.customerName}</TD>
                <TD className="whitespace-nowrap">{order.paymentMethod === "contraentrega" ? "Al recibir" : PAYMENT_LABELS[order.paymentMethod]}</TD>
                <TD className="whitespace-nowrap text-right font-semibold">{money(order.total)}</TD>
                <TD className="whitespace-nowrap">
                  {order.hasVoucher ? (
                    <button type="button" className="min-h-10 font-semibold text-acero-700 underline" onClick={() => setViewing(order)}>
                      Ver imagen
                    </button>
                  ) : order.paymentRef ? (
                    <span>Operación {order.paymentRef}</span>
                  ) : (
                    <span className="text-slate-500">No aplica</span>
                  )}
                </TD>
                <TD>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="success" disabled={act.isPending} onClick={() => act.mutate({ order, action: "confirmar" })}>
                      Confirmar
                    </Button>
                    <Button size="sm" variant="danger" disabled={act.isPending} onClick={() => setRejecting(order)}>
                      Rechazar
                    </Button>
                  </div>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}

      {viewing ? <VoucherDialog order={viewing} onClose={() => setViewing(null)} /> : null}
      <Modal
        open={Boolean(rejecting)}
        onClose={() => setRejecting(null)}
        title={`Rechazar ${rejecting?.number ?? ""}`}
        description="El pedido se cancela y el cliente lo verá así en su seguimiento."
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRejecting(null)}>Volver</Button>
            <Button variant="danger" loading={act.isPending} onClick={() => rejecting && act.mutate({ order: rejecting, action: "cancelar" })}>
              Rechazar pedido
            </Button>
          </>
        }
      >
        <p>{rejecting?.customerName}, {money(rejecting?.total ?? 0)}.</p>
      </Modal>
    </Card>
  );
}

function VoucherDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const voucher = useQuery({
    queryKey: ["voucher", order.id],
    queryFn: () => api.get<{ dataUrl: string }>(`/api/orders/${order.id}/voucher`),
    staleTime: Infinity,
  });
  return (
    <Modal open onClose={onClose} title={`Constancia de ${order.number}`} description={`${order.customerName}, ${money(order.total)}`} size="sm">
      {voucher.data ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={voucher.data.dataUrl} alt="Constancia enviada por el cliente" className="mx-auto max-h-[60vh] rounded-lg" />
      ) : (
        <Spinner label="Cargando constancia…" />
      )}
    </Modal>
  );
}
