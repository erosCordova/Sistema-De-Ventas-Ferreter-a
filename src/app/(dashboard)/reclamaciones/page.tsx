"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { date, money } from "@/lib/format";
import type { Complaint } from "@/lib/store-types";
import { mailtoLink, whatsappLink } from "@/core/store";
import { Badge, Button, Card, EmptyState, Field, Modal, PageHeader, Spinner, TBody, TD, TH, THead, TR, Table, Textarea } from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { complaintsPdf } from "@/lib/report-pdfs";

export default function ComplaintsPage() {
  const [openId, setOpenId] = useState<number | null>(null);
  const query = useQuery({ queryKey: ["complaints"], queryFn: () => api.get<Complaint[]>("/api/complaints") });
  const rows = query.data ?? [];
  const selected = rows.find((row) => row.id === openId) ?? null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Reclamaciones"
        description="Libro de Reclamaciones virtual. La ley da 15 días hábiles para responder, sin prórroga."
        actions={<PdfButton filename="reclamaciones.pdf" disabled={rows.length === 0} build={() => complaintsPdf(rows)} />}
      />
      <Card>
        {query.isLoading ? (
          <Spinner label="Cargando hojas…" />
        ) : query.isError ? (
          <EmptyState title="No se pudieron cargar" description={query.error.message} />
        ) : rows.length === 0 ? (
          <EmptyState title="Sin reclamaciones" description="Las hojas que envíen tus clientes aparecen aquí." />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Hoja</TH>
                <TH>Fecha</TH>
                <TH>Tipo</TH>
                <TH>Cliente</TH>
                <TH>Producto o servicio</TH>
                <TH>Estado</TH>
                <TH className="text-right">Acción</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.id}>
                  <TD className="whitespace-nowrap font-semibold">{row.number}</TD>
                  <TD className="whitespace-nowrap text-slate-500">{date(row.createdAt)}</TD>
                  <TD>{row.kind === "reclamo" ? "Reclamo" : "Queja"}</TD>
                  <TD>{row.name}</TD>
                  <TD className="min-w-48">{row.itemDescription}</TD>
                  <TD>
                    <Badge tone={row.status === "pendiente" ? "warning" : "success"}>
                      {row.status === "pendiente" ? "Por responder" : "Respondido"}
                    </Badge>
                  </TD>
                  <TD className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setOpenId(row.id)}>Abrir</Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      {selected ? <ComplaintDialog key={selected.id} complaint={selected} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

function ComplaintDialog({ complaint, onClose }: { complaint: Complaint; onClose: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [response, setResponse] = useState(complaint.response ?? "");

  const reply = useMutation({
    mutationFn: () => api.patch(`/api/complaints/${complaint.id}`, { response }),
    onSuccess: async () => {
      toast.success("Respuesta guardada", "Envíasela también al cliente por correo o WhatsApp.");
      await queryClient.invalidateQueries({ queryKey: ["complaints"] });
    },
    onError: (error) => toast.error("No se pudo guardar", error.message),
  });
  const message = `Respuesta a tu hoja ${complaint.number}:\n\n${complaint.response ?? ""}`;

  return (
    <Modal
      open
      onClose={onClose}
      title={`${complaint.kind === "reclamo" ? "Reclamo" : "Queja"} ${complaint.number}`}
      description={`Presentado el ${date(complaint.createdAt)}`}
      footer={
        can("admin") ? (
          <Button loading={reply.isPending} disabled={response.trim().length < 10} onClick={() => reply.mutate()}>
            Guardar respuesta
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg bg-slate-100 p-3">
          <p className="font-semibold">{complaint.name}</p>
          <p>Documento {complaint.doc}. Celular {complaint.phone}. {complaint.email}</p>
          <p>{complaint.address}</p>
          {complaint.guardian ? <p>Apoderado: {complaint.guardian}</p> : null}
        </div>
        <div>
          <p className="font-semibold">
            {complaint.itemType === "producto" ? "Producto" : "Servicio"}: {complaint.itemDescription}
            {complaint.amount !== null ? `, ${money(complaint.amount)}` : ""}
          </p>
          <p className="mt-2 whitespace-pre-line">{complaint.detail}</p>
          <p className="mt-2 font-semibold">Pedido del cliente</p>
          <p className="whitespace-pre-line">{complaint.request}</p>
        </div>

        <Field label="Respuesta de la tienda">
          <Textarea rows={5} maxLength={1500} value={response} disabled={!can("admin")} onChange={(event) => setResponse(event.target.value)} />
        </Field>
        {complaint.response ? (
          <div className="flex flex-wrap gap-4">
            <a className="font-semibold text-acero-700 underline" href={mailtoLink(complaint.email, `Respuesta ${complaint.number}`, message)}>
              Enviar por correo
            </a>
            <a className="font-semibold text-emerald-700 underline" href={whatsappLink(complaint.phone, message)} target="_blank" rel="noreferrer">
              Enviar por WhatsApp
            </a>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
