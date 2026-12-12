import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Semi_Condensed } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-barlow" });
const display = Barlow_Semi_Condensed({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-barlow-semi",
});

export const metadata: Metadata = {
  title: { default: "Ferretería", template: "%s · Ferretería" },
  description: "Catálogo y pedidos en línea de ferretería.",
};

export const viewport: Viewport = { themeColor: "#16324F" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${body.variable} ${display.variable}`}>
      <body className="min-h-screen bg-slate-100 font-sans text-slate-900">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
