import { money } from "@/lib/format";
import type { StoreSettings } from "@/lib/store-types";

/** Huincha de medir: cuánto falta para que el delivery salga gratis. */
export function Huincha({ store, itemsTotal }: { store: StoreSettings; itemsTotal: number }) {
  if (!store.deliveryEnabled) return <p className="t-huincha-text">Recoge tu pedido en la tienda</p>;
  if (store.freeDeliveryFrom <= 0) {
    return <p className="t-huincha-text">Delivery {money(store.deliveryFee)}</p>;
  }

  const missing = Math.max(store.freeDeliveryFrom - itemsTotal, 0);
  const progress = Math.min(itemsTotal / store.freeDeliveryFrom, 1) * 100;

  return (
    <div>
      <p className="t-huincha-text" aria-live="polite">
        {missing > 0 ? `Te faltan ${money(missing)} para delivery gratis` : "Tienes delivery gratis"}
      </p>
      <div
        className="t-huincha"
        role="progressbar"
        aria-label="Avance hacia el delivery gratis"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
      >
        <div className="t-huincha-fill" style={{ width: `${progress}%` }} />
        <div className="t-huincha-ticks" />
      </div>
      <p className="t-huincha-goal">Meta {money(store.freeDeliveryFrom)}</p>
    </div>
  );
}
