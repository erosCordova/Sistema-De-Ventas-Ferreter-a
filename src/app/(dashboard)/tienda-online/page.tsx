"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { priceWithIgv } from "@/core/store";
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
  Textarea,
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
        title="Ajustes de la tienda"
        description="Lo que ven tus clientes: tu empresa, cobros, entrega, catálogo y promociones."
        actions={
          <>
            <a href="/tienda" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-acero-700 hover:underline">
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

  type TextKey =
    | "storeName" | "whatsapp" | "yapeNumber" | "plinNumber" | "payeeName" | "bankAccount"
    | "deliveryArea" | "pickupAddress" | "openingHours" | "businessName" | "ruc" | "businessAddress";

  const field = (key: TextKey, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <Input value={form[key]} onChange={(event) => set({ [key]: event.target.value })} />
    </Field>
  );
  const check = (key: "deliveryEnabled" | "codEnabled" | "enabled", label: string) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-2">
      <input type="checkbox" className="h-5 w-5 accent-acero-700" checked={form[key]} onChange={(event) => set({ [key]: event.target.checked })} />
      {label}
    </label>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card>
        <CardHeader title="Tu empresa" description="Se muestra a los clientes en «Nosotros» y en el Libro de Reclamaciones." />
        <CardBody className="grid gap-3 sm:grid-cols-2">
          {field("storeName", "Nombre de la tienda")}
          {field("whatsapp", "WhatsApp de la tienda", "9 dígitos")}
          {field("businessName", "Razón social")}
          {field("ruc", "RUC", "11 dígitos")}
          {field("businessAddress", "Dirección de la tienda")}
          {field("openingHours", "Horario de atención", "ej. Lun a sáb, 8:00 a 19:00")}
          <Field label="Sobre la empresa" className="sm:col-span-2">
            <Textarea rows={3} maxLength={600} value={form.about} onChange={(event) => set({ about: event.target.value })} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Cobros" />
        <CardBody className="grid gap-3 sm:grid-cols-2">
          {field("yapeNumber", "Número de Yape", "vacío = no se ofrece")}
          {field("plinNumber", "Número de Plin", "vacío = no se ofrece")}
          {field("payeeName", "Titular de los pagos")}
          {field("bankAccount", "Cuenta para transferencias", "banco y número")}
          <div className="sm:col-span-2">{check("codEnabled", "Acepto pago contraentrega")}</div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Entrega" />
        <CardBody className="grid gap-3 sm:grid-cols-2">
          <Field label="Precio del delivery (S/)">
            <Input type="number" min={0} step="0.10" value={form.deliveryFee} onChange={(event) => set({ deliveryFee: Number(event.target.value) })} />
          </Field>
          <Field label="Delivery gratis desde (S/)" hint="0 = nunca">
            <Input type="number" min={0} step="1" value={form.freeDeliveryFrom} onChange={(event) => set({ freeDeliveryFrom: Number(event.target.value) })} />
          </Field>
          {field("deliveryArea", "Zona de reparto")}
          {field("pickupAddress", "Dirección para recojo")}
          <div className="sm:col-span-2">{check("deliveryEnabled", "Hay delivery a domicilio")}</div>
        </CardBody>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          {check("enabled", "Tienda abierta")}
          <p className="text-sm text-slate-500">Los clientes pueden pedir solo cuando está marcada.</p>
        </div>
        <Button type="submit" size="lg" loading={save.isPending}>Guardar ajustes</Button>
      </Card>
    </form>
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
    <div className="space-y-4">
    <SupplierCatalog />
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
                    <p className="text-xs text-slate-400">{item.sku}</p>
                  </TD>
                  <TD className="text-right text-xs">{money(priceWithIgv(item.price))}</TD>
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
    </div>
  );
}

/** Botón de carga de las listas del proveedor; desaparece cuando ya están todas. */
function SupplierCatalog() {
  const { can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [margin, setMargin] = useState("0");
  const [stock, setStock] = useState("0");
  const status = useQuery({
    queryKey: ["catalog-import"],
    queryFn: () => api.get<{ total: number; loaded: number }>("/api/store-admin/catalog-import"),
    enabled: can("admin"),
  });
  const load = useMutation({
    mutationFn: () =>
      api.post<{ created: number; skipped: number }>("/api/store-admin/catalog-import", {
        marginPercent: Number(margin) || 0,
        initialStock: Number(stock) || 0,
      }),
    onSuccess: async (result) => {
      toast.success(`${result.created} productos cargados`);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast.error("No se pudo cargar el catálogo", error.message),
  });

  if (!status.data || status.data.loaded >= status.data.total) return null;
  const pending = status.data.total - status.data.loaded;

  return (
    <Card>
      <CardHeader
        title="Cargar las listas de FADINFER"
        description={`${pending} productos por cargar, con su foto, medidas y precio por caja. Los que ya existen no se tocan.`}
      />
      <CardBody>
        <form
          className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            load.mutate();
          }}
        >
          <Field label="Recargo sobre la lista (%)" hint="0 = precios tal cual">
            <Input type="number" min={0} max={300} step="0.5" value={margin} onChange={(event) => setMargin(event.target.value)} />
          </Field>
          <Field label="Stock inicial de cada producto" hint="0 = se ven agotados">
            <Input type="number" min={0} step="1" value={stock} onChange={(event) => setStock(event.target.value)} />
          </Field>
          <Button type="submit" size="lg" className="sm:mt-6" loading={load.isPending}>Cargar productos</Button>
        </form>
      </CardBody>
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
          <input type="checkbox" className="h-4 w-4 accent-acero-700" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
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
              <span className="font-semibold text-slate-900">{promo.code}</span>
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
