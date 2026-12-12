"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Mail, MessageCircle, PackageCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { dateTime, money } from "@/lib/format";
import type { AdminOrder } from "@/lib/store-types";
import {
  PAYMENT_LABELS,
  allowedActions,
  changeDue,
  mailtoLink,
  statusLabel,
  whatsappLink,
  type OrderAction,
  type OrderStatus,
} from "@/core/store";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Tabs,
} from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { onlineOrdersPdf } from "@/lib/report-pdfs";

type Group = "nuevos" | "curso" | "entregados" | "cancelados";

const GROUPS: Record<Group, OrderStatus[]> = {
  nuevos: ["nuevo"],
  curso: ["confirmado", "preparado", "en_camino"],
  entregados: ["entregado"],
  cancelados: ["cancelado"],
};

const GROUP_LABELS: Record<Group, string> = {
  nuevos: "Por atender",
  curso: "En curso",
  entregados: "Entregados",
  cancelados: "Cancelados",
};

const TONES = {
  nuevo: "warning",
  confirmado: "info",
  preparado: "violet",
  en_camino: "violet",
  entregado: "success",
  cancelado: "danger",
} as const;

function actionLabel(action: OrderAction, order: AdminOrder): string {
  if (action === "confirmar") return order.paymentMethod === "contraentrega" ? "Aceptar pedido" : "Confirmar pago";
  if (action === "preparar") return "Marcar preparado";
  if (action === "despachar") return "Salió a reparto";
  if (action === "entregar") return "Marcar entregado";
  return "Cancelar pedido";
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Orders />
    </Suspense>
  );
}

function Orders() {
  const initial = useSearchParams().get("grupo");
  const [group, setGroup] = useState<Group>(initial && initial in GROUPS ? (initial as Group) : "nuevos");
  const [openId, setOpenId] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ["orders", group],
    queryFn: () => api.get<AdminOrder[]>(`/api/orders?status=${GROUPS[group].join(",")}`),
    refetchInterval: 20_000,
  });
  const orders = query.data ?? [];
  const selected = orders.find((order) => order.id === openId) ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pedidos en línea"
        description="Revisa el pago, prepara y entrega. La venta, el Kardex y la caja se registran solos."
        actions={
          <>
            <a href="/tienda" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-acero-700 underline">
              <ExternalLink className="h-3.5 w-3.5" /> Ver tienda
            </a>
            <PdfButton
              filename={`pedidos-en-linea_${group}.pdf`}
              disabled={orders.length === 0}
              build={() => onlineOrdersPdf(orders, GROUP_LABELS[group])}
            />
            <Tabs
              value={group}
              onChange={(value) => {
                setGroup(value);
                setOpenId(null);
              }}
              tabs={(Object.keys(GROUP_LABELS) as Group[]).map((value) => ({ value, label: GROUP_LABELS[value] }))}
            />
          </>
        }
      />

      {query.isLoading ? (
        <Spinner label="Cargando pedidos…" />
      ) : query.isError ? (
        <Card>
          <EmptyState title="No se pudieron cargar los pedidos" description={query.error.message} />
        </Card>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState icon={<PackageCheck className="h-5 w-5" />} title="No hay pedidos aquí" description="Los pedidos de la tienda aparecen solos, sin recargar la página." />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {orders.map((order) => (
            <Card key={order.id} className="flex flex-col gap-2 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-xl font-bold">{order.number}</p>
                <Badge tone={TONES[order.status]}>{statusLabel(order.status, order.deliveryType)}</Badge>
              </div>
              <p className="font-semibold">{order.customerName}</p>
              <p className="text-sm text-slate-500">
                {dateTime(order.createdAt)}
                <br />
                {order.deliveryType === "delivery" ? order.address : "Recoge en tienda"}
              </p>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-slate-600">{PAYMENT_LABELS[order.paymentMethod]}</p>
                <p className="font-display text-2xl font-bold">{money(order.total)}</p>
              </div>
              <Button className="mt-auto w-full" variant="outline" onClick={() => setOpenId(order.id)}>
                Revisar pedido
              </Button>
            </Card>
          ))}
        </div>
      )}

      {selected ? <OrderDialog key={selected.id} order={selected} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

function OrderDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [collectedWith, setCollectedWith] = useState<"efectivo" | "yape">("efectivo");
  const [received, setReceived] = useState(order.cashTendered ? String(order.cashTendered) : "");
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

  const voucher = useQuery({
    queryKey: ["voucher", order.id],
    queryFn: () => api.get<{ dataUrl: string }>(`/api/orders/${order.id}/voucher`),
    enabled: order.hasVoucher && can("admin", "vendedor"),
    staleTime: Infinity,
  });

  const act = useMutation({
    mutationFn: (action: OrderAction) => api.patch(`/api/orders/${order.id}`, { action, collectedWith, reason }),
    onSuccess: async () => {
      toast.success(`Pedido ${order.number} actualizado`);
      await queryClient.invalidateQueries();
      onClose();
    },
    onError: (error) => {
      toast.error("No se pudo actualizar el pedido", error.message);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const actions = allowedActions(order.status, order.deliveryType).filter(
    (action) => can("admin", "vendedor") || action === "preparar" || action === "despachar",
  );
  const collects = order.paymentMethod === "contraentrega" && actions.includes("entregar");
  const change = received ? changeDue(order.total, Number(received)) : null;
  const link = `${window.location.origin}/tienda/pedido/${order.token}`;
  const message = `Hola ${order.customerName}, este es tu pedido ${order.number} por ${money(order.total)}. Síguelo y descarga tu nota de venta aquí: ${link}`;

  return (
    <Modal
      open
      onClose={onClose}
      title={`Pedido ${order.number}`}
      description={`${statusLabel(order.status, order.deliveryType)}${order.saleNumber ? `. Venta ${order.saleNumber}` : ""}`}
      footer={
        cancelling ? (
          <>
            <Button variant="outline" onClick={() => setCancelling(false)}>Volver</Button>
            <Button variant="danger" loading={act.isPending} disabled={reason.trim().length < 4} onClick={() => act.mutate("cancelar")}>
              Confirmar cancelación
            </Button>
          </>
        ) : (
          actions.map((action) =>
            action === "cancelar" ? (
              <Button key={action} variant="ghost" onClick={() => setCancelling(true)}>Cancelar pedido</Button>
            ) : (
              <Button key={action} loading={act.isPending} onClick={() => act.mutate(action)}>
                {actionLabel(action, order)}
              </Button>
            ),
          )
        )
      }
    >
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 rounded-lg bg-slate-100 p-3 sm:grid-cols-2">
          <div>
            <p className="font-medium text-slate-900">{order.customerName}</p>
            <p>Celular {order.customerPhone}</p>
            {order.customerEmail ? <p>{order.customerEmail}</p> : null}
            <p>
              {order.receiptType === "factura" ? "Pide factura, RUC " : "Boleta"}
              {order.customerDoc ? (order.receiptType === "factura" ? order.customerDoc : `, DNI ${order.customerDoc}`) : ""}
            </p>
          </div>
          <div>
            <p className="font-medium text-slate-900">
              {order.deliveryType === "delivery" ? "Entrega a domicilio" : "Recojo en tienda"}
            </p>
            {order.address ? <p>{order.address}</p> : null}
            {order.reference ? <p>Referencia: {order.reference}</p> : null}
            {order.notes ? <p>Indicaciones: {order.notes}</p> : null}
          </div>
        </div>

        <ul className="divide-y divide-slate-200">
          {order.items.map((item) => (
            <li key={item.productId} className="flex justify-between gap-3 py-2">
              <span>{item.quantity} × {item.name}</span>
              <span className="font-medium">{money(item.amount)}</span>
            </li>
          ))}
          {order.deliveryFee > 0 ? (
            <li className="flex justify-between gap-3 py-2">
              <span>Delivery</span>
              <span>{money(order.deliveryFee)}</span>
            </li>
          ) : null}
          <li className="flex justify-between gap-3 py-2 text-sm font-semibold">
            <span>Total{order.promoCode ? ` con código ${order.promoCode}` : ""}</span>
            <span>{money(order.total)}</span>
          </li>
        </ul>

        {order.paymentMethod !== "contraentrega" ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-medium">
              {PAYMENT_LABELS[order.paymentMethod]}
              {order.paymentRef ? `, operación ${order.paymentRef}` : ""}
            </p>
            <p>Confirma solo después de ver el abono en tu cuenta. Una captura se puede falsificar.</p>
            {voucher.data ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={voucher.data.dataUrl} alt="Constancia enviada por el cliente" className="mt-2 max-h-72 rounded-lg border border-amber-200" />
            ) : order.hasVoucher && voucher.isLoading ? (
              <Spinner label="Cargando constancia…" />
            ) : null}
          </div>
        ) : null}

        {collects ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Cobrado con">
              <Select value={collectedWith} onChange={(event) => setCollectedWith(event.target.value as "efectivo" | "yape")}>
                <option value="efectivo">Efectivo</option>
                <option value="yape">Yape / Plin</option>
              </Select>
            </Field>
            {collectedWith === "efectivo" ? (
              <>
                <Field label="Recibido (S/)">
                  <Input type="number" min={0} step="0.10" value={received} onChange={(event) => setReceived(event.target.value)} />
                </Field>
                <div>
                  <p className="text-xs font-medium text-slate-700">Vuelto</p>
                  <p className="mt-2 text-lg font-semibold text-emerald-700">
                    {received ? (change === null ? "Falta dinero" : money(change)) : "—"}
                  </p>
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {cancelling ? (
          <Field label="Motivo de la cancelación">
            <Input value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} />
          </Field>
        ) : null}

        <div className="flex flex-wrap gap-3 text-xs font-medium">
          <a className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline" href={whatsappLink(order.customerPhone, message)} target="_blank" rel="noreferrer">
            <MessageCircle className="h-4 w-4" /> Enviar por WhatsApp
          </a>
          {order.customerEmail ? (
            <a className="inline-flex items-center gap-1.5 text-acero-700 hover:underline" href={mailtoLink(order.customerEmail, `Tu pedido ${order.number}`, message)}>
              <Mail className="h-4 w-4" /> Enviar por correo
            </a>
          ) : null}
          <span className="text-slate-500">Pidió recibirlo por {order.receiptChannel === "correo" ? "correo" : "WhatsApp"}</span>
        </div>
      </div>
    </Modal>
  );
}
