"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Package,
  Receipt,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useDashboard } from "@/lib/hooks";
import { dateTime, integer, money, METHOD_LABELS } from "@/lib/format";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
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

export default function PanelPage() {
  const { data, isLoading, error, refetch } = useDashboard();

  if (isLoading) return <Spinner label="Cargando panel…" />;

  if (error || !data) {
    return (
      <Card>
        <EmptyState
          icon={<AlertTriangle className="h-5 w-5" />}
          title="No se pudo cargar el panel"
          description={error instanceof Error ? error.message : "Revisa la conexión con la API."}
          action={
            <button
              type="button"
              onClick={() => refetch()}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white"
            >
              Reintentar
            </button>
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Panel de control"
        description={`Resumen operativo del ${new Date().toLocaleDateString("es-PE", { dateStyle: "long" })}`}
        actions={
          <Link
            href="/ventas"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-700"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Registrar venta
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Ventas de hoy"
          value={money(data.today.salesTotal)}
          hint={`${data.today.salesCount} comprobante(s) emitido(s)`}
          icon={<TrendingUp className="h-4 w-4" />}
          tone="indigo"
        />
        <StatCard
          label="Ticket promedio"
          value={money(data.today.ticketAverage)}
          hint={`${integer(data.today.unitsSold)} unidad(es) vendida(s)`}
          icon={<Receipt className="h-4 w-4" />}
          tone="emerald"
        />
        <StatCard
          label="Caja neta de hoy"
          value={money(data.today.cashNet)}
          hint={`Ingresos ${money(data.today.cashIncome)} · Egresos ${money(data.today.cashExpense)}`}
          icon={<Wallet className="h-4 w-4" />}
          tone="amber"
        />
        <StatCard
          label="Inventario valorizado"
          value={money(data.inventory.value)}
          hint={`${integer(data.inventory.units)} unidades en ${data.inventory.products} SKU`}
          icon={<Boxes className="h-4 w-4" />}
          tone="slate"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Ventas de los últimos 7 días"
            description="Monto total facturado por día (incluye IGV)"
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <CardBody>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: number) => `S/ ${value}`}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value ?? 0))}
                    labelFormatter={(label) => `Día ${String(label ?? "")}`}
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid #e2e8f0",
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total"
                    stroke="#4f46e5"
                    strokeWidth={2}
                    fill="url(#salesGradient)"
                    name="Ventas"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Stock mínimo"
            description="Productos que requieren reposición"
            icon={<AlertTriangle className="h-4 w-4" />}
            actions={
              <Link href="/productos" className="text-xs font-medium text-indigo-600 hover:underline">
                Ver catálogo
              </Link>
            }
          />
          <CardBody className="px-0 py-0">
            {data.lowStock.length === 0 ? (
              <EmptyState title="Todo el stock está en orden" description="No hay productos por debajo del mínimo." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.lowStock.map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-800">{product.name}</p>
                      <p className="text-[11px] text-slate-400">{product.sku}</p>
                    </div>
                    <Badge tone={product.stock === 0 ? "danger" : "warning"}>
                      {product.stock} / mín. {product.minStock}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Productos más vendidos"
            description="Últimos 30 días por unidades"
            icon={<Package className="h-4 w-4" />}
          />
          <CardBody className="px-0 py-0">
            {data.topProducts.length === 0 ? (
              <EmptyState title="Sin ventas registradas" />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Producto</TH>
                    <TH className="text-right">Unidades</TH>
                    <TH className="text-right">Venta</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.topProducts.map((product) => (
                    <TR key={product.productId}>
                      <TD>
                        <p className="text-xs font-medium text-slate-800">{product.name}</p>
                        <p className="text-[11px] text-slate-400">{product.sku}</p>
                      </TD>
                      <TD className="text-right text-xs font-medium">{integer(product.units)}</TD>
                      <TD className="text-right text-xs">{money(product.total)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Últimas ventas"
            description="Comprobantes emitidos recientemente"
            icon={<Receipt className="h-4 w-4" />}
            actions={
              <Link href="/ventas" className="text-xs font-medium text-indigo-600 hover:underline">
                Historial
              </Link>
            }
          />
          <CardBody className="px-0 py-0">
            {data.recentSales.length === 0 ? (
              <EmptyState title="Aún no hay ventas" />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Comprobante</TH>
                    <TH>Cliente</TH>
                    <TH className="text-right">Total</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.recentSales.map((sale) => (
                    <TR key={sale.id}>
                      <TD>
                        <p className="font-mono text-[11px] text-slate-700">{sale.number ?? "—"}</p>
                        <p className="text-[11px] text-slate-400">{dateTime(sale.createdAt)}</p>
                      </TD>
                      <TD>
                        <p className="text-xs text-slate-700">{sale.customerName}</p>
                        <p className="text-[11px] text-slate-400">
                          {METHOD_LABELS[sale.method] ?? sale.method}
                        </p>
                      </TD>
                      <TD className="text-right">
                        <span className="text-xs font-semibold text-slate-900">{money(sale.total)}</span>
                        {sale.status === "anulada" ? (
                          <Badge tone="danger" className="ml-1">
                            Anulada
                          </Badge>
                        ) : null}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Últimos movimientos de Kardex"
          description="Entradas y salidas de almacén con saldo valorizado"
          icon={<Boxes className="h-4 w-4" />}
          actions={
            <Link href="/kardex" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
              Ver Kardex <ArrowRight className="h-3 w-3" />
            </Link>
          }
        />
        <CardBody className="px-0 py-0">
          {data.latestKardex.length === 0 ? (
            <EmptyState title="Sin movimientos de almacén" />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Fecha</TH>
                  <TH>Producto</TH>
                  <TH>Motivo</TH>
                  <TH className="text-right">Cant.</TH>
                  <TH className="text-right">Saldo</TH>
                </TR>
              </THead>
              <TBody>
                {data.latestKardex.map((movement) => (
                  <TR key={movement.id}>
                    <TD className="whitespace-nowrap text-[11px] text-slate-500">
                      {dateTime(movement.createdAt)}
                    </TD>
                    <TD>
                      <p className="text-xs text-slate-800">{movement.productName}</p>
                      <p className="text-[11px] text-slate-400">{movement.sku}</p>
                    </TD>
                    <TD className="max-w-[260px] truncate text-[11px] text-slate-500">
                      {movement.reason}
                    </TD>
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
                    <TD className="text-right text-xs">{movement.balance}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
