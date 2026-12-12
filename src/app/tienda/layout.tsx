import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Semi_Condensed } from "next/font/google";
import "./tienda.css";

const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-barlow" });
const display = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-barlow-semi",
});

export const metadata: Metadata = {
  title: "Tienda en línea",
  description: "Haz tu pedido de ferretería, paga con Yape, Plin o contraentrega y síguelo en línea.",
};

export const viewport: Viewport = { themeColor: "#16324F" };

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return <div className={`t-root ${body.variable} ${display.variable}`}>{children}</div>;
}
