"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, MessageCircle, Search } from "lucide-react";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { Customer, CustomerList } from "@/lib/types";
import { mailtoLink, whatsappLink } from "@/core/store";
import { normalizeName } from "@/core/customers";
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Spinner, TBody, TD, TH, THead, TR, Table } from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { customersPdf } from "@/lib/report-pdfs";

export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const query = useQuery({ queryKey: ["customers"], queryFn: () => api.get<CustomerList>("/api/customers") });

  const needle = normalizeName(search);
  const all = query.data?.customers ?? [];
  const rows = needle
    ? all.filter((customer) =>
        normalizeName(`${customer.name} ${customer.doc ?? ""} ${customer.phone ?? ""} ${customer.email ?? ""}`).includes(needle),
      )
    : all;
  const selected = all.find((customer) => customer.id === openId) ?? null;
  const anonymous = query.data?.anonymousSales ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Clientes"
        description="Se arman solos con tus ventas en caja y los pedidos de la tienda."
        actions={<PdfButton filename="clientes.pdf" disabled={rows.length === 0} build={() => customersPdf(rows, search.trim())} />}
      />

      <label className="relative block max-w-md">
        <span className="sr-only">Buscar cliente</span>
        <Search aria-hidden className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
        <Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, DNI, RUC o celular" />
      </label>

      <Card>
        {query.isLoading ? (
          <Spinner label="Cargando clientes…" />
        ) : query.isError ? (
          <EmptyState title="No se pudieron cargar" description={query.error.message} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={search ? "Sin coincidencias" : "Todavía no hay clientes"}
            description={search ? "Prueba con otro nombre o número." : "Aparecen al anotar el nombre o el DNI en la caja, o cuando llega un pedido."}
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Cliente</TH>
                <TH className="hidden md:table-cell">Contacto</TH>
                <TH className="hidden text-right md:table-cell">Compras</TH>
                <TH className="text-right">Total comprado</TH>
                <TH className="hidden md:table-cell">Último movimiento</TH>
                <TH className="text-right">Acción</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((customer) => (
                <TR key={customer.id}>
                  <TD>
                    <p className="font-semibold">{customer.name}</p>
                    <p className="text-xs text-slate-500">{customer.doc ?? "Sin documento"}</p>
                    {customer.openOrders > 0 ? <Badge tone="warning" className="mt-1 md:hidden">Pedido en curso</Badge> : null}
                  </TD>
                  <TD className="hidden text-slate-500 md:table-cell">
                    <p className="whitespace-nowrap">{customer.phone ?? "Sin celular"}</p>
                    {customer.email ? <p className="text-xs">{customer.email}</p> : null}
                  </TD>
                  <TD className="hidden text-right md:table-cell">{customer.purchases}</TD>
                  <TD className="whitespace-nowrap text-right font-semibold">{money(customer.total)}</TD>
                  <TD className="hidden whitespace-nowrap text-slate-500 md:table-cell">
                    {date(customer.lastAt)}
                    {customer.openOrders > 0 ? <Badge tone="warning" className="ml-2">Pedido en curso</Badge> : null}
                  </TD>
                  <TD className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setOpenId(customer.id)}>Ver</Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {anonymous > 0 ? (
        <p className="text-sm text-slate-500">
          Además hay {anonymous} {anonymous === 1 ? "venta" : "ventas"} sin cliente identificado por {money(query.data?.anonymousTotal)}.
        </p>
      ) : null}

      {selected ? <CustomerDialog customer={selected} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

const CONTACT_LINK = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50";

function CustomerDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const greeting = `Hola ${customer.name}, `;
  return (
    <Modal
      open
      onClose={onClose}
      title={customer.name}
      description={`${customer.purchases} ${customer.purchases === 1 ? "compra" : "compras"} por ${money(customer.total)}`}
    >
      <div className="space-y-4">
        {customer.phone || customer.email ? (
          <div className="flex flex-wrap gap-2">
            {customer.phone ? (
              <a className={CONTACT_LINK} href={whatsappLink(customer.phone, greeting)} target="_blank" rel="noreferrer">
                <MessageCircle aria-hidden className="h-4 w-4" /> WhatsApp {customer.phone}
              </a>
            ) : null}
            {customer.email ? (
              <a className={CONTACT_LINK} href={mailtoLink(customer.email, "Tu compra", greeting)} target="_blank" rel="noreferrer">
                <Mail aria-hidden className="h-4 w-4" /> Correo
              </a>
            ) : null}
          </div>
        ) : null}
        <ul className="divide-y divide-slate-200">
          {customer.history.map((entry) => (
            <li key={`${entry.kind}-${entry.label}`} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <div>
                <a className="font-semibold text-acero-700 hover:underline" href={entry.path} target="_blank" rel="noreferrer">
                  {entry.label}
                </a>
                <p className="text-xs text-slate-500">
                  {date(entry.date)}, {entry.channel === "linea" ? "tienda en línea" : "caja"}, {entry.status.toLowerCase()}
                </p>
              </div>
              <span className="font-semibold">{money(entry.total)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
