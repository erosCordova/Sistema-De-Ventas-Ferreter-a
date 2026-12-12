"use client";

import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { changeDue, PAYMENT_LABELS, type DeliveryType, type OrderPayment, type Pricing } from "@/core/store";
import { money } from "@/lib/format";
import type { Promo, StoreSettings } from "@/lib/store-types";
import { compressImage } from "./image";

export type CheckoutForm = {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerDoc: string;
  receiptType: "boleta" | "factura";
  receiptChannel: "whatsapp" | "correo";
  deliveryType: DeliveryType;
  address: string;
  reference: string;
  paymentMethod: OrderPayment;
  paymentRef: string;
  voucher: string;
  cashTendered: string;
  promoCode: string;
  notes: string;
  acceptPrivacy: boolean;
};

export function availableMethods(store: StoreSettings): OrderPayment[] {
  return [
    ...(store.yapeNumber ? (["yape"] as const) : []),
    ...(store.plinNumber ? (["plin"] as const) : []),
    ...(store.bankAccount ? (["transferencia"] as const) : []),
    ...(store.codEnabled ? (["contraentrega"] as const) : []),
  ];
}

export function emptyForm(store: StoreSettings): CheckoutForm {
  return {
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerDoc: "",
    receiptType: "boleta",
    receiptChannel: "whatsapp",
    deliveryType: store.deliveryEnabled ? "delivery" : "recojo",
    address: "",
    reference: "",
    paymentMethod: availableMethods(store)[0] ?? "contraentrega",
    paymentRef: "",
    voucher: "",
    cashTendered: "",
    promoCode: "",
    notes: "",
    acceptPrivacy: false,
  };
}

function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="t-choice">
      <legend>{legend}</legend>
      <div className="t-choice-row">
        {options.map((option) => (
          <label key={option.value} className={value === option.value ? "t-chip is-on" : "t-chip"}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="t-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Checkout({
  store,
  form,
  pricing,
  promo,
  onChange,
  onPromo,
  onCheckPromo,
  onSubmit,
}: {
  store: StoreSettings;
  form: CheckoutForm;
  pricing: Pricing;
  promo: Promo | null;
  onChange: (patch: Partial<CheckoutForm>) => void;
  onPromo: (promo: Promo | null) => void;
  onCheckPromo: (code: string, phone: string) => Promise<Promo>;
  onSubmit: () => Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [promoError, setPromoError] = useState("");
  const [copied, setCopied] = useState("");

  const methods = availableMethods(store);
  const prepaid = form.paymentMethod !== "contraentrega";
  const payTo =
    form.paymentMethod === "yape"
      ? store.yapeNumber
      : form.paymentMethod === "plin"
        ? store.plinNumber
        : store.bankAccount;
  const tendered = Number(form.cashTendered);
  const change = form.cashTendered ? changeDue(pricing.total, tendered) : null;

  async function pickVoucher(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    try {
      onChange({ voucher: await compressImage(file) });
    } catch {
      setError("No pudimos leer esa imagen. Prueba con una captura en JPG o PNG.");
    }
  }

  async function applyPromo() {
    setPromoError("");
    onPromo(null);
    try {
      onPromo(await onCheckPromo(form.promoCode, form.customerPhone));
    } catch (cause) {
      setPromoError(cause instanceof Error ? cause.message : "No se pudo validar el código");
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      await onSubmit();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo enviar el pedido");
    } finally {
      setSending(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
    } catch {
      setCopied("");
    }
  }

  return (
    <form className="t-form" onSubmit={submit}>
      <section className="t-section">
        <h3>Tus datos</h3>
        <Field label={form.receiptType === "factura" ? "Razón social" : "Tu nombre"}>
          <input required minLength={3} maxLength={120} autoComplete="name" value={form.customerName} onChange={(e) => onChange({ customerName: e.target.value })} />
        </Field>
        <Field label="Celular">
          <input required type="tel" inputMode="tel" maxLength={20} autoComplete="tel" placeholder="9XX XXX XXX" value={form.customerPhone} onChange={(e) => onChange({ customerPhone: e.target.value })} />
        </Field>
      </section>

      <section className="t-section">
        {store.deliveryEnabled ? (
          <Choice
            legend="Entrega"
            name="entrega"
            value={form.deliveryType}
            onChange={(deliveryType) => onChange({ deliveryType })}
            options={[
              { value: "delivery", label: "A domicilio" },
              { value: "recojo", label: "Recojo en tienda" },
            ]}
          />
        ) : (
          <h3>Recojo en tienda</h3>
        )}
        {form.deliveryType === "delivery" ? (
          <>
            <Field label="Dirección de entrega">
              <input required minLength={8} maxLength={200} autoComplete="street-address" value={form.address} onChange={(e) => onChange({ address: e.target.value })} />
            </Field>
            <Field label="Referencia (opcional)">
              <input maxLength={200} value={form.reference} onChange={(e) => onChange({ reference: e.target.value })} />
            </Field>
            {store.deliveryArea ? <p className="t-note">Repartimos en: {store.deliveryArea}</p> : null}
          </>
        ) : store.pickupAddress ? (
          <p className="t-note">Recoge en: {store.pickupAddress}</p>
        ) : null}
      </section>

      <section className="t-section">
        <Choice
          legend="Forma de pago"
          name="pago"
          value={form.paymentMethod}
          onChange={(paymentMethod) => onChange({ paymentMethod })}
          options={methods.map((method) => ({ value: method, label: PAYMENT_LABELS[method] }))}
        />

        {prepaid ? (
          <div className="t-pay">
            <p>
              Paga <strong>{money(pricing.total)}</strong>
              {store.payeeName ? ` a nombre de ${store.payeeName}` : ""} y envíanos la constancia.
            </p>
            <div className="t-pay-number">
              <span>{payTo}</span>
              <button type="button" className="t-link" onClick={() => copy(payTo)}>
                {copied === payTo ? "Copiado" : "Copiar"}
              </button>
            </div>
            {form.voucher ? (
              <div className="t-voucher">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.voucher} alt="Constancia adjunta" />
                <button type="button" className="t-link" onClick={() => onChange({ voucher: "" })}>
                  Quitar constancia
                </button>
              </div>
            ) : (
              <label className="t-upload">
                Subir constancia
                <input type="file" accept="image/*" onChange={pickVoucher} />
              </label>
            )}
            <Field label={form.voucher ? "Número de operación (opcional)" : "O escribe el número de operación"}>
              <input inputMode="numeric" maxLength={40} value={form.paymentRef} onChange={(e) => onChange({ paymentRef: e.target.value })} />
            </Field>
          </div>
        ) : (
          <div className="t-pay">
            <Field label="¿Con cuánto pagarás? (opcional)">
              <input inputMode="decimal" type="number" min={0} step="0.10" value={form.cashTendered} onChange={(e) => onChange({ cashTendered: e.target.value })} />
            </Field>
            {form.cashTendered ? (
              <p className={change === null ? "t-error" : "t-ok"} aria-live="polite">
                {change === null ? "Ese monto no cubre el total" : `Te llevaremos ${money(change)} de vuelto`}
              </p>
            ) : null}
          </div>
        )}
      </section>

      <section className="t-section">
        <Choice
          legend="Comprobante"
          name="comprobante"
          value={form.receiptType}
          onChange={(receiptType) => onChange({ receiptType })}
          options={[
            { value: "boleta", label: "Boleta" },
            { value: "factura", label: "Factura" },
          ]}
        />
        <Field label={form.receiptType === "factura" ? "RUC" : "DNI (opcional)"}>
          <input required={form.receiptType === "factura"} inputMode="numeric" maxLength={11} pattern={form.receiptType === "factura" ? "\\d{11}" : "\\d{8}|\\d{11}"} value={form.customerDoc} onChange={(e) => onChange({ customerDoc: e.target.value })} />
        </Field>
        <Choice
          legend="Enviar el documento por"
          name="envio"
          value={form.receiptChannel}
          onChange={(receiptChannel) => onChange({ receiptChannel })}
          options={[
            { value: "whatsapp", label: "WhatsApp" },
            { value: "correo", label: "Correo" },
          ]}
        />
        {form.receiptChannel === "correo" ? (
          <Field label="Correo">
            <input required type="email" maxLength={160} autoComplete="email" value={form.customerEmail} onChange={(e) => onChange({ customerEmail: e.target.value })} />
          </Field>
        ) : null}
      </section>

      <section className="t-section">
        <div className="t-promo">
          <Field label="Código de promoción (opcional)">
            <input maxLength={30} value={form.promoCode} onChange={(e) => { onPromo(null); setPromoError(""); onChange({ promoCode: e.target.value.toUpperCase() }); }} />
          </Field>
          <button type="button" className="t-secondary" onClick={applyPromo} disabled={form.promoCode.trim().length < 3}>
            Aplicar
          </button>
        </div>
        {promo ? <p className="t-ok">{promo.percent} % de descuento{promo.minTotal > 0 ? ` desde ${money(promo.minTotal)}` : ""}</p> : null}
        {promoError ? <p className="t-error">{promoError}</p> : null}
        <Field label="Indicaciones (opcional)">
          <textarea maxLength={300} rows={2} value={form.notes} onChange={(e) => onChange({ notes: e.target.value })} />
        </Field>
        <label className="t-check">
          <input type="checkbox" required checked={form.acceptPrivacy} onChange={(e) => onChange({ acceptPrivacy: e.target.checked })} />
          <span>Acepto que usen mis datos solo para atender y entregar este pedido.</span>
        </label>
      </section>

      <div className="t-confirm">
        {error ? <p className="t-error" role="alert">{error}</p> : null}
        <dl className="t-totals">
          <div><dt>Productos (incluye IGV)</dt><dd>{money(pricing.itemsTotal + pricing.discount)}</dd></div>
          {pricing.discount > 0 ? <div className="t-ok"><dt>Descuento</dt><dd>− {money(pricing.discount)}</dd></div> : null}
          {form.deliveryType === "delivery" ? (
            <div><dt>Delivery</dt><dd>{pricing.deliveryFee === 0 ? "Gratis" : money(pricing.deliveryFee)}</dd></div>
          ) : null}
          <div className="t-grand"><dt>Total</dt><dd>{money(pricing.total)}</dd></div>
        </dl>
        <button type="submit" className="t-primary" disabled={sending || methods.length === 0}>
          {sending ? "Enviando pedido…" : "Confirmar pedido"}
        </button>
      </div>
    </form>
  );
}
