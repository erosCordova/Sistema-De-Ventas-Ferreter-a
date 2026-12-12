import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Nota de venta",
  // Los comprobantes son privados: que ningún buscador los guarde.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ReceiptLayout({ children }: { children: React.ReactNode }) {
  return children;
}
