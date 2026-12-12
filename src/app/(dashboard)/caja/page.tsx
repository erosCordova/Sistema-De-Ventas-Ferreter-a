"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Plus, Wallet } from "lucide-react";
import { api, buildQuery } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCashMovements, useCashSummary, useCreateCashMovement } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { dateTime, money, METHOD_LABELS, todayInput, date } from "@/lib/format";
import type { CashMovement, PaymentMethod } from "@/lib/types";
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
  StatCard,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { cashPdf } from "@/lib/report-pdfs";

const SOURCE_LABELS: Record<string, string> = {
  venta: "Venta",
  compra: "Compra",
  devolucion: "Devolución",
  manual: "Manual",
};

export default function CajaPage() {
  const { can } = useAuth();
  const toast = useToast();
  const isAdmin = can("admin");

  const [from, setFrom] = useState(todayInput());
  const [to, setTo] = useState(todayInput());
  const [method, setMethod] = useState("");
  const [kind, setKind] = useState("");

  const summary = useCashSummary({ from, to });
  const movements = useCashMovements({
    from,
    to,
    method: method || undefined,
    kind: kind || undefined,
  });
  const createMovement = useCreateCashMovement();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    kind: "egreso" as "ingreso" | "egreso",
    method: "efectivo" as PaymentMethod,
    amount: "",
    concept: "",
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Monto inválido");
      return;
    }
    if (form.concept.trim().length < 4) {
      toast.error("Describe el concepto del movimiento");
      return;
    }
    try {
      await createMovement.mutateAsync({
        kind: form.kind,
        method: form.method,
        amount,
        concept: form.concept.trim(),
      });
      toast.success("Movimiento registrado", `${form.kind === "ingreso" ? "+" : "-"}${money(amount)}`);
      setOpen(false);
      setForm({ kind: "egreso", method: "efectivo", amount: "", concept: "" });
    } catch (error) {
      toast.error("No se pudo registrar", error instanceof Error ? error.message : undefined);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Movimientos de caja"
        description="Ingresos y egresos por método de pago, con movimientos manuales del administrador."
        actions={
          <>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-9 w-[140px]" />
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-9 w-[140px]" />
            <PdfButton
              filename={`caja_${from}_a_${to}.pdf`}
              disabled={!summary.data}
              build={async () =>
                cashPdf(
                  await api.get<CashMovement[]>(
                    `/api/cash${buildQuery({ from, to, method: method || undefined, kind: kind || undefined, limit: 5000 })}`,
                  ),
                  summary.data!,
                  from,
                  to,
                  [kind ? `Solo ${kind}s` : "", method ? `Método: ${METHOD_LABELS[method] ?? method}` : ""].filter(Boolean),
                )
              }
            />
            {isAdmin ? (
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Movimiento manual
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Ingresos"
          value={money(summary.data?.totalIncome ?? 0)}
          hint={`${summary.data?.count ?? 0} movimiento(s)`}
          icon={<ArrowDownLeft className="h-4 w-4" />}
          tone="emerald"
        />
        <StatCard
          label="Egresos"
          value={money(summary.data?.totalExpense ?? 0)}
          hint="Compras, devoluciones y gastos"
          icon={<ArrowUpRight className="h-4 w-4" />}
          tone="rose"
        />
        <StatCard
          label="Saldo neto"
          value={money(summary.data?.net ?? 0)}
          hint={from === to ? date(from) : `Del ${date(from)} al ${date(to)}`}
          icon={<Wallet className="h-4 w-4" />}
          tone="indigo"
        />
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Por método</p>
          <ul className="mt-2 space-y-1 text-xs">
            {(summary.data?.byMethod ?? []).map((row) => (
              <li key={row.method} className="flex justify-between gap-2">
                <span className="text-slate-500">{METHOD_LABELS[row.method] ?? row.method}</span>
                <span className={row.net >= 0 ? "font-medium text-emerald-600" : "font-medium text-rose-600"}>
                  {money(row.net)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Movimientos de caja"
          description="Cada venta, compra y devolución genera su movimiento automáticamente"
          icon={<Wallet className="h-4 w-4" />}
          actions={
            <div className="flex items-center gap-2">
              <Select value={kind} onChange={(event) => setKind(event.target.value)} className="h-9 w-[130px]">
                <option value="">Todos</option>
                <option value="ingreso">Ingresos</option>
                <option value="egreso">Egresos</option>
              </Select>
              <Select value={method} onChange={(event) => setMethod(event.target.value)} className="h-9 w-[210px]">
                <option value="">Todos los métodos</option>
                {Object.entries(METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          }
        />
        <CardBody className="px-0 py-0">
          {movements.isLoading ? (
            <Spinner label="Cargando movimientos…" />
          ) : (movements.data?.length ?? 0) === 0 ? (
            <EmptyState icon={<Wallet className="h-5 w-5" />} title="Sin movimientos en el rango" />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Fecha</TH>
                  <TH>Concepto</TH>
                  <TH>Origen</TH>
                  <TH>Método</TH>
                  <TH>Usuario</TH>
                  <TH className="text-right">Monto</TH>
                </TR>
              </THead>
              <TBody>
                {movements.data?.map((movement) => (
                  <TR key={movement.id}>
                    <TD className="whitespace-nowrap text-xs text-slate-500">
                      {dateTime(movement.createdAt)}
                    </TD>
                    <TD className="max-w-[320px] truncate text-xs text-slate-800">{movement.concept}</TD>
                    <TD>
                      <Badge
                        tone={
                          movement.source === "venta"
                            ? "info"
                            : movement.source === "compra"
                              ? "violet"
                              : movement.source === "devolucion"
                                ? "warning"
                                : "neutral"
                        }
                      >
                        {SOURCE_LABELS[movement.source] ?? movement.source}
                      </Badge>
                    </TD>
                    <TD className="text-xs text-slate-600">{METHOD_LABELS[movement.method] ?? movement.method}</TD>
                    <TD className="text-xs text-slate-600">{movement.userName}</TD>
                    <TD className="text-right">
                      <span
                        className={
                          movement.kind === "ingreso"
                            ? "text-xs font-semibold text-emerald-600"
                            : "text-xs font-semibold text-rose-600"
                        }
                      >
                        {movement.kind === "ingreso" ? "+" : "-"}
                        {money(movement.amount)}
                      </span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardBody>
      </Card>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Movimiento manual de caja"
        description="Para gastos operativos, retiros o ajustes autorizados."
        size="sm"
      >
        <form onSubmit={submit} className="space-y-3">
          <Field label="Tipo">
            <Select
              value={form.kind}
              onChange={(event) => setForm({ ...form, kind: event.target.value as "ingreso" | "egreso" })}
            >
              <option value="ingreso">Ingreso</option>
              <option value="egreso">Egreso</option>
            </Select>
          </Field>
          <Field label="Método">
            <Select
              value={form.method}
              onChange={(event) => setForm({ ...form, method: event.target.value as PaymentMethod })}
            >
              {Object.entries(METHOD_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Monto">
            <Input
              type="number"
              min={0}
              step="0.01"
              value={form.amount}
              onChange={(event) => setForm({ ...form, amount: event.target.value })}
              placeholder="150.00"
            />
          </Field>
          <Field label="Concepto">
            <Input
              value={form.concept}
              onChange={(event) => setForm({ ...form, concept: event.target.value })}
              placeholder="Pago de servicio de internet"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createMovement.isPending}>
              Registrar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
