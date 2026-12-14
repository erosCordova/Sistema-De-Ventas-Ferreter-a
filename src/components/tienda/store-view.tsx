"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Marquee } from "@/components/fx/effects";
import { PortalCanvas } from "@/components/fx/portal-canvas";
import { netAt } from "@/core/list-price";
import { priceOrder, priceWithIgv, whatsappLink } from "@/core/store";
import { money } from "@/lib/format";
import type { Catalogue, CatalogueProduct, Promo } from "@/lib/store-types";
import type { Cart } from "./cart";
import { Checkout, emptyForm, type CheckoutForm } from "./checkout";
import { Huincha } from "./huincha";
import { BackIcon, CartIcon, CloseIcon, ProductArt, SearchIcon } from "./icons";
import { StoreFooter, StoreHeader } from "./shell";

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f"]/g, "").toLowerCase();

type Line = { product: CatalogueProduct; quantity: number };
type OnQuantity = (id: number, quantity: number) => void;

const MAX_PER_LINE = 999;

const UNIT_PLURALS: Record<string, string> = { MILLAR: "millares", CIENTO: "cientos", KG: "kg", UND: "unidades" };
const unitName = (unit: string, quantity: number) =>
  quantity === 1 ? unit.toLowerCase() : (UNIT_PLURALS[unit] ?? unit.toLowerCase());

/** Lo máximo que se puede pedir; 0 si no alcanza ni para la compra mínima. */
const limitOf = (product: CatalogueProduct) => {
  const limit = Math.min(product.available, MAX_PER_LINE);
  return limit >= product.minQuantity ? limit : 0;
};

const quantityInCart = (cart: Cart, product: CatalogueProduct) => {
  const quantity = Math.min(cart[product.id] ?? 0, limitOf(product));
  return quantity >= product.minQuantity ? quantity : 0;
};

const unitNet = (product: CatalogueProduct, quantity: number) =>
  netAt({ net: product.netPrice, boxQuantity: product.boxQuantity, boxNet: product.boxNetPrice }, quantity);

function Stepper({ product, quantity, onQuantity }: { product: CatalogueProduct; quantity: number; onQuantity: OnQuantity }) {
  // Lo que se está escribiendo se aplica al salir del campo, para no saltar al mínimo a media cifra.
  const [draft, setDraft] = useState<string | null>(null);
  const limit = limitOf(product);

  function commit() {
    if (draft === null) return;
    const value = Math.floor(Number(draft));
    if (draft !== "" && Number.isFinite(value)) {
      onQuantity(product.id, value <= 0 ? 0 : Math.min(Math.max(value, product.minQuantity), limit));
    }
    setDraft(null);
  }

  return (
    <div className="t-stepper">
      <button type="button" aria-label={`Quitar uno de ${product.name}`} onClick={() => onQuantity(product.id, quantity - 1 < product.minQuantity ? 0 : quantity - 1)}>−</button>
      <input
        inputMode="numeric"
        aria-label={`Cantidad de ${product.name}`}
        value={draft ?? String(quantity)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 3))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
      <button type="button" aria-label={`Agregar uno de ${product.name}`} disabled={quantity >= limit} onClick={() => onQuantity(product.id, quantity + 1)}>+</button>
    </div>
  );
}

/** Una ficha por artículo: las medidas de una familia se eligen dentro de ella. */
function ProductCard({ title, products, cart, onQuantity }: { title: string; products: CatalogueProduct[]; cart: Cart; onQuantity: OnQuantity }) {
  const [selected, setSelected] = useState<number | null>(null);
  const product =
    products.find((item) => item.id === selected) ??
    products.find((item) => quantityInCart(cart, item) > 0) ??
    products.find((item) => limitOf(item) > 0) ??
    products[0];
  const quantity = quantityInCart(cart, product);
  const soldOut = limitOf(product) === 0;
  const unit = product.unit.toLowerCase();
  const inCart = products.filter((item) => quantityInCart(cart, item) > 0).length;
  const variant = product.variant && product.variant !== "estándar" ? product.variant : "";

  return (
    <article className={soldOut ? "t-card is-out" : "t-card"}>
      <div className={product.imageUrl ? "t-thumb has-photo" : "t-thumb"}>
        {product.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.imageUrl} alt={title} loading="lazy" referrerPolicy="no-referrer" />
        ) : (
          <ProductArt category={product.category} />
        )}
      </div>
      <p className="t-family">{product.category}</p>
      <h3>{title}</h3>
      {product.description ? <p className="t-desc">{product.description}</p> : null}
      {products.length > 1 ? (
        <label className="t-size">
          <span>Medida</span>
          <select value={product.id} onChange={(event) => setSelected(Number(event.target.value))}>
            {products.map((item) => (
              <option key={item.id} value={item.id}>
                {item.variant}
                {limitOf(item) === 0 ? " (agotado)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : variant ? (
        <p className="t-single-size">{variant}</p>
      ) : null}
      <p className={soldOut ? "t-stock is-out" : product.available <= 5 ? "t-stock is-low" : "t-stock"}>
        {soldOut ? "Agotado" : product.available <= 5 ? `Quedan ${product.available}` : "En stock"}
      </p>
      {product.minQuantity > 1 ? (
        <p className="t-offer">Mínimo {product.minQuantity} {unitName(product.unit, product.minQuantity)}</p>
      ) : null}
      {product.boxQuantity && product.boxNetPrice ? (
        <p className="t-offer">
          Desde {product.boxQuantity} {unitName(product.unit, product.boxQuantity)}: <strong>{money(priceWithIgv(product.boxNetPrice))}</strong> c/u
        </p>
      ) : null}
      <div className="t-card-foot">
        <p className="t-price">
          {money(priceWithIgv(unitNet(product, quantity || 1)))}
          <small>por {unit}</small>
        </p>
        {quantity > 0 ? (
          <Stepper key={product.id} product={product} quantity={quantity} onQuantity={onQuantity} />
        ) : (
          <button type="button" className="t-add" disabled={soldOut} aria-label={`Agregar ${product.name}`} onClick={() => onQuantity(product.id, product.minQuantity)}>
            {soldOut ? "Agotado" : "Agregar"}
          </button>
        )}
      </div>
      {inCart > (quantity > 0 ? 1 : 0) ? (
        <p className="t-in-cart">En tu carrito: {inCart} {inCart === 1 ? "medida" : "medidas"}</p>
      ) : null}
    </article>
  );
}

function groupProducts(products: CatalogueProduct[]) {
  const groups = new Map<string, { key: string; title: string; products: CatalogueProduct[] }>();
  for (const product of products) {
    const key = product.family ?? `producto-${product.id}`;
    const group = groups.get(key);
    if (group) group.products.push(product);
    else groups.set(key, { key, title: product.family ?? product.name, products: [product] });
  }
  return [...groups.values()];
}

type Order = "destacado" | "menor" | "mayor" | "nombre";

type Group = ReturnType<typeof groupProducts>[number];

const lowestPrice = (group: Group) => Math.min(...group.products.map((product) => product.netPrice));

function sortGroups(groups: Group[], order: Order) {
  if (order === "destacado") return groups;
  return [...groups].sort((a, b) => {
    if (order === "nombre") return a.title.localeCompare(b.title, "es");
    return order === "menor" ? lowestPrice(a) - lowestPrice(b) : lowestPrice(b) - lowestPrice(a);
  });
}

/** Algunos productos repartidos por el catálogo para la cinta de la portada. */
function tickerItems(products: CatalogueProduct[]) {
  const step = Math.max(1, Math.floor(products.length / 14));
  return products
    .filter((_, index) => index % step === 0)
    .slice(0, 14)
    .map((product) => `${product.name} — ${money(priceWithIgv(product.netPrice))}`);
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

function CartLines({ lines, onQuantity }: { lines: Line[]; onQuantity: OnQuantity }) {
  if (lines.length === 0) {
    return <p className="t-note">Tu carrito está vacío. Agrega productos del catálogo.</p>;
  }
  return (
    <ul className="t-lines">
      {lines.map(({ product, quantity }) => (
        <li key={product.id}>
          <div>
            <p className="t-line-name">{product.name}</p>
            <p className="t-line-unit">
              {money(priceWithIgv(unitNet(product, quantity)))} por {product.unit.toLowerCase()}
              {unitNet(product, quantity) < product.netPrice ? <strong> · precio por caja</strong> : null}
            </p>
            <p className="t-line-price">{money(priceWithIgv(unitNet(product, quantity) * quantity))}</p>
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
  const [order, setOrder] = useState<Order>("destacado");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const catalogRef = useRef<HTMLElement>(null);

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
    const quantity = quantityInCart(cart, product);
    return quantity > 0 ? [{ product, quantity }] : [];
  });
  const priceLines = lines.map((line) => ({
    productId: line.product.id,
    quantity: line.quantity,
    netPrice: line.product.netPrice,
    boxQuantity: line.product.boxQuantity,
    boxNetPrice: line.product.boxNetPrice,
  }));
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
  const words = needle.split(/\s+/).filter(Boolean);
  const visible = products.filter((product) => {
    if (category && product.category !== category) return false;
    const text = normalize(`${product.name} ${product.category}`);
    return words.every((word) => text.includes(word));
  });
  const groups = sortGroups(
    groupProducts(visible).filter((group) => !onlyAvailable || group.products.some((product) => limitOf(product) > 0)),
    order,
  );

  function goToCatalog() {
    catalogRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function searchFromCover(event: FormEvent) {
    event.preventDefault();
    goToCatalog();
  }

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

  const payment = paymentPhrase(store);
  const promise = [
    store.deliveryEnabled ? "Pide hoy y recíbelo en tu obra." : "Pide en línea y recoge en la tienda.",
    store.deliveryEnabled && store.freeDeliveryFrom > 0 ? `Delivery gratis desde ${money(store.freeDeliveryFrom)}.` : "",
    payment,
  ].filter(Boolean).join(" ");

  const count = `${groups.length} ${groups.length === 1 ? "producto" : "productos"}`;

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
      <StoreHeader name={store.storeName} active="/tienda" onCart={() => setDrawer("carrito")} />

      <section className="t-portal">
        <div className="t-portal-art aurora">
          <div><PortalCanvas intensity={0.9} /></div>
        </div>
        <div className="t-portal-shade vignette" />

        <div className="t-portal-body">
          <p className="t-label">{store.storeName}</p>
          <h1>
            <span>Ferretería</span>
            <span className="outline-text">en línea</span>
          </h1>
          <p className="t-lede">{promise}</p>

          <form className="t-search is-cover" role="search" onSubmit={searchFromCover}>
            <SearchIcon />
            <input type="search" aria-label="Buscar productos" placeholder="Busca pernos, tornillos, tarugos" value={search} onChange={(event) => setSearch(event.target.value)} />
            {needle ? <button type="submit" className="t-link">Ver {count}</button> : null}
          </form>

          <div className="t-portal-actions">
            <button type="button" className="t-primary" onClick={goToCatalog}>Ver el catálogo</button>
            {store.whatsapp ? (
              <a className="t-secondary" href={whatsappLink(store.whatsapp, "Hola, quiero hacer un pedido")} target="_blank" rel="noreferrer">WhatsApp</a>
            ) : null}
          </div>
        </div>

        <div className="t-ticker">
          <Marquee items={tickerItems(products)} seconds={90} />
        </div>
      </section>

      <main className="t-catalog" ref={catalogRef}>
        <div className="t-toolbar">
          <div className="t-wrap">
            <nav className="t-cats" aria-label="Categorías">
              {["", ...categories].map((item) => (
                <button key={item} type="button" className={category === item ? "is-on" : ""} aria-pressed={category === item} onClick={() => setCategory(item)}>
                  {item || "Todo"}
                </button>
              ))}
            </nav>
            <label className="t-search">
              <SearchIcon />
              <input type="search" aria-label="Buscar en el catálogo" placeholder="Buscar en el catálogo" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
          </div>
        </div>

        <div className="t-wrap">
          <div className="t-results">
            <div>
              <p className="t-label">{needle ? `Resultados para «${search.trim()}»` : category || "Catálogo"}</p>
              <h2>{count}</h2>
            </div>
            <div className="t-filters">
              <select aria-label="Ordenar productos" value={order} onChange={(event) => setOrder(event.target.value as Order)}>
                <option value="destacado">Destacados</option>
                <option value="menor">Precio: menor a mayor</option>
                <option value="mayor">Precio: mayor a menor</option>
                <option value="nombre">Nombre: A a Z</option>
              </select>
              <button type="button" className="t-toggle" aria-pressed={onlyAvailable} onClick={() => setOnlyAvailable((value) => !value)}>
                Solo en stock
              </button>
            </div>
          </div>

          {groups.length === 0 ? (
            <p className="t-note">
              {products.length === 0 ? "Aún no hay productos publicados." : "No encontramos ese producto. Prueba con otra palabra."}
            </p>
          ) : (
            <div className="t-grid">
              {groups.map((group) => (
                <ProductCard key={group.key} title={group.title} products={group.products} cart={cart} onQuantity={onQuantity} />
              ))}
            </div>
          )}
          {store.whatsapp ? (
            <p className="t-ask">
              ¿No encuentras algo? <a href={whatsappLink(store.whatsapp, "Hola, estoy buscando un producto")}>Pregúntanos por WhatsApp</a>
            </p>
          ) : null}

          <section className="t-trust t-reveal" aria-label="Cómo comprar">
            <div>
              <h3>{store.deliveryEnabled ? "Delivery o recojo" : "Recojo en tienda"}</h3>
              <p>
                {store.deliveryEnabled
                  ? `Te lo llevamos a la obra o lo recoges en la tienda.${store.freeDeliveryFrom > 0 ? ` El delivery es gratis desde ${money(store.freeDeliveryFrom)}.` : ""}`
                  : "Haz tu pedido en línea y pasa a recogerlo."}
              </p>
            </div>
            <div>
              <h3>Paga como prefieras</h3>
              <p>{payment || "Coordinamos el pago contigo al confirmar el pedido."}</p>
            </div>
            <div>
              <h3>Sigue tu pedido</h3>
              <p>Cada pedido tiene su propio enlace para ver en qué va, sin crear una cuenta.</p>
            </div>
          </section>
        </div>
      </main>

      <StoreFooter store={store} />

      <div className="t-float">
        {units > 0 ? (
          <div className="t-float-note">
            <Huincha store={store} itemsTotal={pricing.itemsTotal} />
          </div>
        ) : null}
        <button type="button" className="t-float-button" aria-label={`Ver carrito, ${units} productos, ${money(pricing.itemsTotal)}`} onClick={() => setDrawer("carrito")}>
          <CartIcon />
          Carrito
          {units > 0 ? (
            <>
              <span className="t-count">{units}</span>
              <strong>{money(pricing.itemsTotal)}</strong>
            </>
          ) : null}
        </button>
      </div>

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
