import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: "KARDEX · Sistema de Gestión Comercial",
  description:
    "ERP ligero de compras, ventas, devoluciones, caja e inventario Kardex para distribuidoras y ferreterías.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="min-h-screen bg-slate-100 font-sans text-slate-900">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
