"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { priceOrder, priceWithIgv, whatsappLink } from "@/core/store";
import { money } from "@/lib/format";
import type { Catalogue, CatalogueProduct, Promo } from "@/lib/store-types";
import type { Cart } from "./cart";
import { Checkout, emptyForm, type CheckoutForm } from "./checkout";
import { Huincha } from "./huincha";
import { BackIcon, BookIcon, CloseIcon, ProductArt } from "./icons";
import { StoreFooter, StoreHeader } from "./shell";

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type Line = { product: CatalogueProduct; quantity: number };

function Stepper({ product, quantity, onQuantity }: { product: CatalogueProduct; quantity: number; onQuantity: (id: number, quantity: number) => void }) {
  return (
    <div className="t-stepper">
      <button type="button" aria-label={`Quitar uno de ${product.name}`} onClick={() => onQuantity(product.id, quantity - 1)}>−</button>
      <span aria-live="polite">{quantity}</span>
      <button type="button" aria-label={`Agregar uno de ${product.name}`} disabled={quantity >= product.available} onClick={() => onQuantity(product.id, quantity + 1)}>+</button>
    </div>
  );
}

function ProductCard({ product, quantity, onQuantity }: { product: CatalogueProduct; quantity: number; onQuantity: (id: number, quantity: number) => void }) {
  const soldOut = product.available === 0;
  return (
    <article className={soldOut ? "t-card is-out" : "t-card"}>
      <div className="t-thumb">
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <ProductArt category={product.category} />
        )}
      </div>
      <h3>{product.name}</h3>
      <p className="t-family">{product.category}</p>
      {product.description ? <p className="t-desc">{product.description}</p> : null}
      <p className={soldOut ? "t-stock is-out" : product.available <= 5 ? "t-stock is-low" : "t-stock"}>
        {soldOut ? "Agotado" : product.available <= 5 ? `Quedan ${product.available}` : "En stock"}
      </p>
      <div className="t-card-foot">
        <p className="t-price">
          {money(priceWithIgv(product.netPrice))}
          <small>por {product.unit.toLowerCase()}</small>
        </p>
        {quantity > 0 ? (
          <Stepper product={product} quantity={quantity} onQuantity={onQuantity} />
        ) : (
          <button type="button" className="t-add" disabled={soldOut} aria-label={`Agregar ${product.name}`} onClick={() => onQuantity(product.id, 1)}>
            <span className="t-add-plus" aria-hidden="true">+</span>
            <span className="t-add-text" aria-hidden="true">Agregar</span>
          </button>
        )}
      </div>
    </article>
  );
}

function paymentPhrase(store: Catalogue["store"]): string {
  const names = [
    store.yapeNumber ? "Yape" : "",
    store.plinNumber ? "Plin" : "",
    store.bankAccount ? "transferencia" : "",
    store.codEnabled ? "al recibir" : "",
  ].filter(Boolean);
  if (names.length === 0) return "";
  const last = names.pop();
  return `Paga con ${names.length > 0 ? `${names.join(", ")} o ${last}` : last}.`;
}

function CartLines({ lines, onQuantity }: { lines: Line[]; onQuantity: (id: number, quantity: number) => void }) {
  if (lines.length === 0) {
    return <p className="t-note">Tu carrito está vacío. Agrega productos del catálogo.</p>;
  }
  return (
    <ul className="t-lines">
      {lines.map(({ product, quantity }) => (
        <li key={product.id}>
          <div>
            <p className="t-line-name">{product.name}</p>
            <p className="t-line-price">{money(priceWithIgv(product.netPrice * quantity))}</p>
          </div>
          <Stepper product={product} quantity={quantity} onQuantity={onQuantity} />
        </li>
      ))}
    </ul>
  );
}

export function StoreView({
  catalogue,
  cart,
  onQuantity,
  onCheckPromo,
  onSubmit,
  startInCart = false,
}: {
  startInCart?: boolean;
  catalogue: Catalogue;
  cart: Cart;
  onQuantity: (productId: number, quantity: number) => void;
  onCheckPromo: (code: string, phone: string) => Promise<Promo>;
  onSubmit: (order: Record<string, unknown>) => Promise<void>;
}) {
  const { store, products, categories } = catalogue;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [drawer, setDrawer] = useState<"carrito" | "datos" | null>(startInCart ? "carrito" : null);
  const [form, setForm] = useState<CheckoutForm>(() => emptyForm(store));
  const [promo, setPromo] = useState<Promo | null>(null);

  useEffect(() => {
    if (!drawer) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawer(null);
    };
    document.addEventListener("keydown", close);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", close);
      document.body.style.overflow = "";
    };
  }, [drawer]);

  const lines: Line[] = products.flatMap((product) => {
    const quantity = Math.min(cart[product.id] ?? 0, product.available);
    return quantity > 0 ? [{ product, quantity }] : [];
  });
  const priceLines = lines.map((line) => ({ productId: line.product.id, quantity: line.quantity, netPrice: line.product.netPrice }));
  const listTotal = priceOrder(priceLines, { deliveryType: "recojo", deliveryFee: 0, freeDeliveryFrom: 0 }).itemsTotal;
  const activePromo = promo && listTotal >= promo.minTotal ? promo : null;
  const pricing = priceOrder(priceLines, {
    deliveryType: form.deliveryType,
    deliveryFee: store.deliveryFee,
    freeDeliveryFrom: store.freeDeliveryFrom,
    percent: activePromo?.percent,
  });
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);

  const needle = normalize(search.trim());
  const visible = products.filter(
    (product) =>
      (!category || product.category === category) &&
      (!needle || normalize(`${product.name} ${product.category}`).includes(needle)),
  );

  async function submit() {
    await onSubmit({
      ...form,
      voucher: form.voucher || undefined,
      cashTendered: form.cashTendered ? Number(form.cashTendered) : undefined,
      promoCode: activePromo?.code ?? "",
      items: lines.map((line) => ({ productId: line.product.id, quantity: line.quantity })),
    });
  }

  if (!store.enabled) {
    return (
      <>
        <StoreHeader name={store.storeName} active="/tienda" />
        <div className="t-closed">
          <h1>La tienda en línea abre pronto</h1>
          <p>Mientras tanto puedes escribirnos o conocer más sobre nosotros.</p>
          {store.whatsapp ? (
            <a className="t-primary" href={whatsappLink(store.whatsapp, "Hola, quiero hacer un pedido")}>Escríbenos por WhatsApp</a>
          ) : null}
        </div>
        <StoreFooter store={store} />
      </>
    );
  }

  const promise = [
    store.deliveryEnabled && store.freeDeliveryFrom > 0 ? `Delivery gratis desde ${money(store.freeDeliveryFrom)}.` : "",
    paymentPhrase(store),
  ].filter(Boolean).join(" ");

  const categoryButtons = ["", ...categories].map((item) => (
    <button key={item} type="button" className={category === item ? "is-on" : ""} aria-pressed={category === item} onClick={() => setCategory(item)}>
      {item || "Todo"}
    </button>
  ));

  const cartPanel = (
    <>
      <Huincha store={store} itemsTotal={pricing.itemsTotal} />
      <CartLines lines={lines} onQuantity={onQuantity} />
      <div className="t-subtotal">
        <span>Subtotal</span>
        <strong>{money(pricing.itemsTotal)}</strong>
      </div>
      <button type="button" className="t-primary" disabled={lines.length === 0} onClick={() => setDrawer("datos")}>
        Continuar al pago
      </button>
    </>
  );

  return (
    <>
      <StoreHeader name={store.storeName} active="/tienda" search={search} onSearch={setSearch} onCart={() => setDrawer("carrito")} />

      <div className="t-wrap t-layout">
        <nav className="t-rail" aria-label="Categorías">
          {categoryButtons}
          <Link href="/tienda/reclamaciones" className="t-rail-book">
            <BookIcon /> Libro de Reclamaciones
          </Link>
        </nav>

        <main>
          <nav className="t-cats" aria-label="Categorías">{categoryButtons}</nav>
          {!needle && !category ? (
            <section className="t-hero">
              <h1>{store.deliveryEnabled ? "Pide hoy y recíbelo en tu obra" : "Pide en línea y recoge en la tienda"}</h1>
              <p>{promise}</p>
            </section>
          ) : (
            <h1 className="t-results">{needle ? `Resultados para «${search.trim()}»` : category}</h1>
          )}
          {visible.length === 0 ? (
            <p className="t-note">
              {products.length === 0 ? "Aún no hay productos publicados." : "No encontramos ese producto. Prueba con otra palabra."}
            </p>
          ) : (
            <div className="t-grid">
              {visible.map((product) => (
                <ProductCard key={product.id} product={product} quantity={Math.min(cart[product.id] ?? 0, product.available)} onQuantity={onQuantity} />
              ))}
            </div>
          )}
          {store.whatsapp ? (
            <p className="t-ask">
              ¿No encuentras algo? <a href={whatsappLink(store.whatsapp, "Hola, estoy buscando un producto")}>Pregúntanos por WhatsApp</a>
            </p>
          ) : null}
        </main>

        <aside className="t-aside" aria-label="Tu carrito">
          <h2>Tu carrito</h2>
          {cartPanel}
        </aside>
      </div>

      <StoreFooter store={store} />

      {units > 0 ? (
        <div className="t-bar">
          <Huincha store={store} itemsTotal={pricing.itemsTotal} />
          <button type="button" className="t-bar-button" onClick={() => setDrawer("carrito")}>
            <span>Ver carrito</span>
            <span>{money(pricing.itemsTotal)}</span>
          </button>
        </div>
      ) : null}

      {drawer ? (
        <div className="t-overlay" onClick={() => setDrawer(null)}>
          <section className="t-drawer" role="dialog" aria-modal="true" aria-label={drawer === "carrito" ? "Tu carrito" : "Completa tu pedido"} onClick={(event) => event.stopPropagation()}>
            <div className="t-drawer-head">
              {drawer === "datos" ? (
                <button type="button" className="t-close" aria-label="Volver al carrito" onClick={() => setDrawer("carrito")}><BackIcon /></button>
              ) : null}
              <h2>{drawer === "carrito" || lines.length === 0 ? "Tu carrito" : "Completa tu pedido"}</h2>
              <button type="button" className="t-close" aria-label="Cerrar" onClick={() => setDrawer(null)}><CloseIcon /></button>
            </div>
            <div className="t-drawer-body">
              {drawer === "carrito" || lines.length === 0 ? (
                <div className="t-section">{cartPanel}</div>
              ) : (
                <Checkout store={store} form={form} pricing={pricing} promo={activePromo} onChange={(patch) => setForm((current) => ({ ...current, ...patch }))} onPromo={setPromo} onCheckPromo={onCheckPromo} onSubmit={submit} />
              )}
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
