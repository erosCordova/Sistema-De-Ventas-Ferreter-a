"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { StoreFooter, StoreHeader, useStoreInfo } from "@/components/tienda/shell";
import { ApiError, api } from "@/lib/api";

const EMPTY = {
  kind: "reclamo" as "reclamo" | "queja",
  name: "",
  doc: "",
  address: "",
  phone: "",
  email: "",
  guardian: "",
  itemType: "producto" as "producto" | "servicio",
  itemDescription: "",
  amount: "",
  detail: "",
  request: "",
  acceptPrivacy: false,
};

export default function ComplaintsBookPage() {
  const router = useRouter();
  const { data: store } = useStoreInfo();
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<typeof EMPTY>) => setForm((current) => ({ ...current, ...patch }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      const { token } = await api.post<{ token: string }>("/api/store/complaints", {
        ...form,
        amount: form.amount ? Number(form.amount) : undefined,
      });
      router.push(`/tienda/reclamaciones/${token}`);
    } catch (cause) {
      const issues = cause instanceof ApiError ? (cause.details as { issues?: { message: string }[] } | undefined)?.issues : undefined;
      setError(issues?.[0]?.message ?? (cause instanceof Error ? cause.message : "No se pudo enviar la hoja"));
      setSending(false);
    }
  }

  return (
    <>
      <StoreHeader name={store?.storeName ?? "Tienda"} />
      <main className="t-page">
        <div>
          <h1 className="t-title">Libro de Reclamaciones</h1>
          {store ? (
            <p className="t-note">
              {store.businessName || store.storeName}
              {store.ruc ? `, RUC ${store.ruc}` : ""}
              {store.businessAddress ? `, ${store.businessAddress}` : ""}
            </p>
          ) : null}
        </div>

        <form className="t-form" onSubmit={submit}>
          <section className="t-section">
            <h2>1. Tus datos</h2>
            <label className="t-field">
              <span>Nombre completo</span>
              <input required minLength={3} maxLength={120} autoComplete="name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </label>
            <div className="t-two">
              <label className="t-field">
                <span>DNI o carné de extranjería</span>
                <input required minLength={8} maxLength={12} value={form.doc} onChange={(e) => set({ doc: e.target.value })} />
              </label>
              <label className="t-field">
                <span>Celular</span>
                <input required type="tel" maxLength={20} autoComplete="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
              </label>
            </div>
            <label className="t-field">
              <span>Correo</span>
              <input required type="email" maxLength={160} autoComplete="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
            </label>
            <label className="t-field">
              <span>Domicilio</span>
              <input required minLength={5} maxLength={200} autoComplete="street-address" value={form.address} onChange={(e) => set({ address: e.target.value })} />
            </label>
            <label className="t-field">
              <span>Padre, madre o apoderado (solo si eres menor de edad)</span>
              <input maxLength={120} value={form.guardian} onChange={(e) => set({ guardian: e.target.value })} />
            </label>
          </section>

          <section className="t-section">
            <h2>2. Lo que compraste o contrataste</h2>
            <div className="t-two">
              <label className="t-field">
                <span>Tipo</span>
                <select value={form.itemType} onChange={(e) => set({ itemType: e.target.value as "producto" | "servicio" })}>
                  <option value="producto">Producto</option>
                  <option value="servicio">Servicio</option>
                </select>
              </label>
              <label className="t-field">
                <span>Monto reclamado (S/, opcional)</span>
                <input type="number" min={0} step="0.10" value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
              </label>
            </div>
            <label className="t-field">
              <span>Descripción</span>
              <input required minLength={3} maxLength={200} value={form.itemDescription} onChange={(e) => set({ itemDescription: e.target.value })} />
            </label>
          </section>

          <section className="t-section">
            <h2>3. Qué pasó</h2>
            <fieldset className="t-choice">
              <legend>Tipo de hoja</legend>
              <div className="t-choice-row">
                {(["reclamo", "queja"] as const).map((kind) => (
                  <label key={kind} className={form.kind === kind ? "t-chip is-on" : "t-chip"}>
                    <input type="radio" name="kind" checked={form.kind === kind} onChange={() => set({ kind })} />
                    {kind === "reclamo" ? "Reclamo" : "Queja"}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="t-note">
              {form.kind === "reclamo"
                ? "Reclamo: no estás conforme con el producto o el servicio."
                : "Queja: no estás conforme con la atención recibida."}
            </p>
            <label className="t-field">
              <span>Detalle</span>
              <textarea required minLength={10} maxLength={1500} rows={4} value={form.detail} onChange={(e) => set({ detail: e.target.value })} />
            </label>
            <label className="t-field">
              <span>Qué solución pides</span>
              <textarea required minLength={5} maxLength={800} rows={3} value={form.request} onChange={(e) => set({ request: e.target.value })} />
            </label>
            <label className="t-check">
              <input type="checkbox" required checked={form.acceptPrivacy} onChange={(e) => set({ acceptPrivacy: e.target.checked })} />
              <span>Acepto que usen estos datos para atender esta hoja.</span>
            </label>
            <p className="t-note">
              La tienda debe responder en un máximo de 15 días hábiles, sin prórroga. Presentar esta hoja no impide acudir a otras vías ni es requisito para denunciar ante el Indecopi.
            </p>
            {error ? <p className="t-error" role="alert">{error}</p> : null}
            <button type="submit" className="t-primary" disabled={sending}>
              {sending ? "Enviando…" : "Enviar hoja"}
            </button>
          </section>
        </form>
      </main>
      {store ? <StoreFooter store={store} /> : null}
    </>
  );
}
