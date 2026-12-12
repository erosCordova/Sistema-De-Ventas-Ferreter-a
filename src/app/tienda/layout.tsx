import type { Metadata } from "next";
import "./tienda.css";

export const metadata: Metadata = {
  title: "Tienda en línea",
  description: "Haz tu pedido de ferretería, paga con Yape, Plin o contraentrega y síguelo en línea.",
};

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return <div className="t-root">{children}</div>;
}
