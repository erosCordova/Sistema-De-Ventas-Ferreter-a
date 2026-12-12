"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { date, money } from "@/lib/format";
import type { Listing, Promotion, StoreSettings } from "@/lib/store-types";
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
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
  Tabs,
} from "@/components/ui";

type Tab = "ajustes" | "catalogo" | "promociones";

function useSave<T>(mutationFn: (body: T) => Promise<unknown>, done: string, after?: () => void) {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      toast.success(done);
      await queryClient.invalidateQueries();
      after?.();
    },
    onError: (error) => {
      const details = (error as { details?: { issues?: { message: string }[] } }).details;
      toast.error("No se pudo guardar", details?.issues?.[0]?.message ?? error.message);
    },
  });
}

export default function StoreAdminPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState<Tab>(can("admin") ? "ajustes" : "catalogo");

  if (!can("admin", "almacenero")) {
    return <PageHeader title="Tienda online" description="Tu rol no administra la tienda." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tienda online"
        description="Lo que ven tus clientes: datos de pago, delivery, productos y promociones."
        actions={
          <>
            <a href="/tienda" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-700 hover:underline">
              <ExternalLink className="h-3.5 w-3.5" /> Ver tienda
            </a>
            <Tabs
              value={tab}
              onChange={setTab}
              tabs={
                can("admin")
                  ? [
                      { value: "ajustes", label: "Ajustes" },
                      { value: "catalogo", label: "Catálogo" },
                      { value: "promociones", label: "Promociones" },
                    ]
                  : [{ value: "catalogo", label: "Catálogo" }]
              }
            />
          </>
        }
      />
      {tab === "ajustes" ? <Settings /> : tab === "catalogo" ? <Listings /> : <Promotions />}
    </div>
  );
}

function Settings() {
  const query = useQuery({
    queryKey: ["store-settings"],
    queryFn: () => api.get<StoreSettings>("/api/store-admin/settings"),
  });
  if (!query.data) return <Spinner label="Cargando ajustes…" />;
  return <SettingsForm initial={query.data} />;
}

function SettingsForm({ initial }: { initial: StoreSettings }) {
  const [form, setForm] = useState(initial);
  const save = useSave((body: StoreSettings) => api.patch("/api/store-admin/settings", body), "Ajustes guardados");
  const set = (patch: Partial<StoreSettings>) => setForm((current) => ({ ...current, ...patch }));

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(form);
  }

  const textFields: { key: "storeName" | "whatsapp" | "yapeNumber" | "plinNumber" | "payeeName" | "bankAccount" | "deliveryArea" | "pickupAddress"; label: string; hint?: string }[] = [
    { key: "storeName", label: "Nombre de la tienda" },
    { key: "whatsapp", label: "WhatsApp de la tienda", hint: "9 dígitos" },
    { key: "yapeNumber", label: "Número de Yape", hint: "vacío = no se ofrece" },
    { key: "plinNumber", label: "Número de Plin", hint: "vacío = no se ofrece" },
    { key: "payeeName", label: "Titular de los pagos" },
    { key: "bankAccount", label: "Cuenta para transferencias", hint: "banco y número" },
    { key: "deliveryArea", label: "Zona de reparto" },
    { key: "pickupAddress", label: "Dirección para recojo" },
  ];

  return (
    <Card>
      <CardHeader title="Ajustes de la tienda" description="La tienda queda cerrada hasta que marques «Tienda abierta»." />
      <CardBody>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {textFields.map((field) => (
              <Field key={field.key} label={field.label} hint={field.hint}>
                <Input value={form[field.key]} onChange={(event) => set({ [field.key]: event.target.value })} />
              </Field>
            ))}
            <Field label="Precio del delivery (S/)">
              <Input type="number" min={0} step="0.10" value={form.deliveryFee} onChange={(event) => set({ deliveryFee: Number(event.target.value) })} />
            </Field>
            <Field label="Delivery gratis desde (S/)" hint="0 = nunca">
              <Input type="number" min={0} step="1" value={form.freeDeliveryFrom} onChange={(event) => set({ freeDeliveryFrom: Number(event.target.value) })} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            {(
              [
                ["deliveryEnabled", "Hay delivery"],
                ["codEnabled", "Acepto contraentrega"],
                ["enabled", "Tienda abierta"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form[key]} onChange={(event) => set({ [key]: event.target.checked })} />
                {label}
              </label>
            ))}
          </div>
          <Button type="submit" loading={save.isPending}>Guardar ajustes</Button>
        </form>
      </CardBody>
    </Card>
  );
}

function Listings() {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Listing | null>(null);
  const query = useQuery({
    queryKey: ["store-listings"],
    queryFn: () => api.get<Listing[]>("/api/store-admin/listings"),
  });
  const needle = search.trim().toLowerCase();
  const rows = (query.data ?? []).filter(
    (item) => !needle || `${item.name} ${item.sku}`.toLowerCase().includes(needle),
  );

  return (
    <Card>
      <CardHeader
        title="Catálogo publicado"
        description="Los productos activos con precio aparecen en la tienda, salvo que los ocultes."
        actions={<Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar producto…" />}
      />
      <CardBody className="px-0 py-0">
        {query.isLoading ? (
          <Spinner />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Producto</TH>
                <TH className="text-right">Precio con IGV</TH>
                <TH className="text-right">Stock</TH>
                <TH className="text-right">Reservado</TH>
                <TH>En la tienda</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {rows.map((item) => (
                <TR key={item.productId}>
                  <TD>
                    <p className="text-xs text-slate-800">{item.name}</p>
                    <p className="font-mono text-[10px] text-slate-400">{item.sku}</p>
                  </TD>
                  <TD className="text-right text-xs">{money(item.price * 1.18)}</TD>
                  <TD className="text-right text-xs">{item.stock}</TD>
                  <TD className="text-right text-xs">{item.reserved}</TD>
                  <TD>
                    <Badge tone={item.hidden || !item.active || item.price <= 0 ? "neutral" : "success"}>
                      {!item.active ? "Inactivo" : item.hidden ? "Oculto" : item.price <= 0 ? "Sin precio" : "Visible"}
                    </Badge>
                  </TD>
                  <TD className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setEditing(item)}>Editar</Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </CardBody>
      {editing ? <ListingDialog key={editing.productId} item={editing} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

function ListingDialog({ item, onClose }: { item: Listing; onClose: () => void }) {
  const [hidden, setHidden] = useState(item.hidden);
  const [imageUrl, setImageUrl] = useState(item.imageUrl);
  const [description, setDescription] = useState(item.description);
  const save = useSave(
    () => api.patch(`/api/store-admin/listings/${item.productId}`, { hidden, imageUrl, description }),
    "Producto actualizado",
    onClose,
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      description={item.sku}
      size="sm"
      footer={<Button loading={save.isPending} onClick={() => save.mutate(undefined)}>Guardar</Button>}
    >
      <div className="space-y-3">
        <Field label="Foto" hint="dirección https">
          <Input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://…" />
        </Field>
        <Field label="Descripción corta">
          <Input value={description} maxLength={240} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
          Ocultar en la tienda
        </label>
      </div>
    </Modal>
  );
}

const EMPTY_PROMO = { code: "", percent: "10", minTotal: "0", phone: "", expiresOn: "" };

function Promotions() {
  const [form, setForm] = useState(EMPTY_PROMO);
  const query = useQuery({
    queryKey: ["store-promotions"],
    queryFn: () => api.get<Promotion[]>("/api/store-admin/promotions"),
  });
  const create = useSave(
    () => api.post("/api/store-admin/promotions", form),
    "Promoción creada",
    () => setForm(EMPTY_PROMO),
  );
  const toggle = useSave(
    (promo: Promotion) => api.patch(`/api/store-admin/promotions/${promo.id}`, { active: !promo.active }),
    "Promoción actualizada",
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    create.mutate(undefined);
  }

  return (
    <Card>
      <CardHeader title="Promociones" description="Entrega el código a los clientes que elijas. Con un celular, solo ese cliente puede usarlo." />
      <CardBody className="space-y-4">
        <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Código">
            <Input required value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} placeholder="OBRA10" />
          </Field>
          <Field label="Descuento %">
            <Input required type="number" min={1} max={50} value={form.percent} onChange={(event) => setForm({ ...form, percent: event.target.value })} />
          </Field>
          <Field label="Compra mínima (S/)">
            <Input type="number" min={0} value={form.minTotal} onChange={(event) => setForm({ ...form, minTotal: event.target.value })} />
          </Field>
          <Field label="Solo para el celular" hint="opcional">
            <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          </Field>
          <Field label="Vence" hint="opcional">
            <Input type="date" value={form.expiresOn} onChange={(event) => setForm({ ...form, expiresOn: event.target.value })} />
          </Field>
          <Button type="submit" loading={create.isPending}>Crear</Button>
        </form>

        <ul className="divide-y divide-slate-100">
          {(query.data ?? []).map((promo) => (
            <li key={promo.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span className="font-mono font-semibold text-slate-900">{promo.code}</span>
              <span className="text-slate-600">
                {promo.percent} %{promo.minTotal > 0 ? ` desde ${money(promo.minTotal)}` : ""}
                {promo.phone ? `, solo ${promo.phone}` : ""}
                {promo.expiresAt ? `, vence ${date(promo.expiresAt)}` : ""}
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={promo.active ? "success" : "neutral"}>{promo.active ? "Activa" : "Pausada"}</Badge>
                <Button size="sm" variant="outline" onClick={() => toggle.mutate(promo)}>
                  {promo.active ? "Pausar" : "Activar"}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}
