"use client";

import { useState } from "react";
import { Mail, Pencil, Phone, Plus, Search, Warehouse } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useCreateSupplier, useProducts, useSuppliers, useUpdateSupplier } from "@/lib/hooks";
import { useToast } from "@/components/toast";
import { supplierSchema } from "@/schemas/supplier";
import { SupplierProducts } from "./supplier-products";
import type { Supplier } from "@/lib/types";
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
  Spinner,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Table,
} from "@/components/ui";
import { PdfButton } from "@/components/pdf-button";
import { suppliersPdf } from "@/lib/report-pdfs";

type FormState = {
  name: string;
  ruc: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
};

const EMPTY: FormState = { name: "", ruc: "", contactName: "", phone: "", email: "", address: "" };

export default function ProveedoresPage() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can("admin", "almacenero");

  const [search, setSearch] = useState("");
  const { data, isLoading } = useSuppliers(search || undefined);
  const createSupplier = useCreateSupplier();
  const updateSupplier = useUpdateSupplier();

  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState<Supplier | null>(null);
  const products = useProducts({});
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setErrors({});
    setOpen(true);
  }

  function openEdit(supplier: Supplier) {
    setEditing(supplier);
    setForm({
      name: supplier.name,
      ruc: supplier.ruc,
      contactName: supplier.contactName ?? "",
      phone: supplier.phone ?? "",
      email: supplier.email ?? "",
      address: supplier.address ?? "",
    });
    setErrors({});
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = supplierSchema.safeParse({ ...form, active: true });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === "string" && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    try {
      if (editing) {
        await updateSupplier.mutateAsync({ id: editing.id, body: parsed.data });
        toast.success("Proveedor actualizado", parsed.data.name);
      } else {
        await createSupplier.mutateAsync(parsed.data);
        toast.success("Proveedor registrado", parsed.data.name);
      }
      setOpen(false);
    } catch (error) {
      toast.error("No se pudo guardar", error instanceof Error ? error.message : undefined);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Proveedores"
        description="Directorio de proveedores con RUC y datos de contacto."
        actions={
          <>
            <PdfButton size="sm" filename="proveedores.pdf" disabled={(data?.length ?? 0) === 0} build={() => suppliersPdf(data ?? [])} />
            {canManage ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Nuevo proveedor
              </Button>
            ) : null}
          </>
        }
      />

      <Card>
        <CardHeader
          title="Directorio"
          description={`${data?.length ?? 0} proveedor(es) activo(s)`}
          icon={<Warehouse className="h-4 w-4" />}
          actions={
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nombre o RUC"
                className="h-9 w-[210px] pl-9"
              />
            </div>
          }
        />
        <CardBody className="px-0 py-0">
          {isLoading ? (
            <Spinner label="Cargando proveedores…" />
          ) : (data?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Warehouse className="h-5 w-5" />}
              title="Sin proveedores"
              description="Registra proveedores para poder cargar compras."
              action={canManage ? <Button size="sm" onClick={openCreate}>Nuevo proveedor</Button> : undefined}
            />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Proveedor</TH>
                  <TH>RUC</TH>
                  <TH>Contacto</TH>
                  <TH>Teléfono</TH>
                  <TH>Correo</TH>
                  <TH>Dirección</TH>
                  <TH className="text-right">Acciones</TH>
                </TR>
              </THead>
              <TBody>
                {data?.map((supplier) => (
                  <TR key={supplier.id}>
                    <TD>
                      <p className="text-xs font-medium text-slate-800">{supplier.name}</p>
                      <Badge tone={supplier.active ? "success" : "neutral"} className="mt-1">
                        {supplier.active ? "Activo" : "Inactivo"}
                      </Badge>
                    </TD>
                    <TD className="text-xs text-slate-600">{supplier.ruc}</TD>
                    <TD className="text-xs text-slate-600">{supplier.contactName ?? "—"}</TD>
                    <TD className="text-xs text-slate-600">
                      {supplier.phone ? (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {supplier.phone}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TD>
                    <TD className="text-xs text-slate-600">
                      {supplier.email ? (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3 text-slate-400" />
                          {supplier.email}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TD>
                    <TD className="max-w-[200px] truncate text-xs text-slate-500">
                      {supplier.address ?? "—"}
                    </TD>
                    <TD className="text-right">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" variant="outline" onClick={() => setAssigning(supplier)}>
                            Productos ({products.data?.data.filter((item) => item.supplierId === supplier.id).length ?? 0})
                          </Button>
                          <button
                            type="button"
                            onClick={() => openEdit(supplier)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            aria-label="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        "—"
                      )}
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
        title={editing ? `Editar ${editing.name}` : "Nuevo proveedor"}
      >
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Razón social" className="sm:col-span-2" error={errors.name}>
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Distribuidora Ferretera Andina SAC"
              />
            </Field>
            <Field label="RUC" hint="11 dígitos" error={errors.ruc}>
              <Input
                value={form.ruc}
                onChange={(event) => setForm({ ...form, ruc: event.target.value.replace(/\D/g, "").slice(0, 11) })}
                placeholder="20512345678"
              />
            </Field>
            <Field label="Contacto">
              <Input
                value={form.contactName}
                onChange={(event) => setForm({ ...form, contactName: event.target.value })}
                placeholder="Luis Ramírez"
              />
            </Field>
            <Field label="Teléfono">
              <Input
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
                placeholder="987654321"
              />
            </Field>
            <Field label="Correo" error={errors.email}>
              <Input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="ventas@proveedor.pe"
              />
            </Field>
            <Field label="Dirección" className="sm:col-span-2">
              <Input
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
                placeholder="Av. Argentina 1450, Lima"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={createSupplier.isPending || updateSupplier.isPending}>
              {editing ? "Guardar cambios" : "Registrar proveedor"}
            </Button>
          </div>
        </form>
      </Modal>

      {assigning ? <SupplierProducts supplier={assigning} onClose={() => setAssigning(null)} /> : null}
    </div>
  );
}
