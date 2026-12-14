"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Boxes,
  ChartColumn,
  ClipboardList,
  Contact,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareWarning,
  PackageCheck,
  Receipt,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS } from "@/lib/format";
import type { AdminOrder, StoreSettings } from "@/lib/store-types";
import { cn, Spinner } from "@/components/ui";

const ALL = ["admin", "vendedor", "almacenero"];

const NAV = [
  { href: "/panel", label: "Resumen", icon: LayoutDashboard, roles: ALL },
  { href: "/pedidos", label: "Pedidos", icon: PackageCheck, roles: ALL },
  { href: "/ventas", label: "Caja", icon: ShoppingCart, roles: ALL },
  { href: "/clientes", label: "Clientes", icon: Contact, roles: ["admin", "vendedor"] },
  { href: "/reportes", label: "Reportes", icon: ChartColumn, roles: ["admin"] },
  { href: "/productos", label: "Productos", icon: Boxes, roles: ALL },
  { href: "/compras", label: "Inventario y compras", icon: ClipboardList, roles: ALL },
  { href: "/proveedores", label: "Proveedores", icon: Truck, roles: ALL },
  { href: "/devoluciones", label: "Devoluciones", icon: ArrowLeftRight, roles: ALL },
  { href: "/caja", label: "Movimientos de caja", icon: Wallet, roles: ["admin", "vendedor"] },
  { href: "/kardex", label: "Kardex", icon: Receipt, roles: ALL },
  { href: "/reclamaciones", label: "Reclamaciones", icon: MessageSquareWarning, roles: ["admin", "vendedor"] },
  { href: "/tienda-online", label: "Ajustes de la tienda", icon: Settings, roles: ["admin", "almacenero"] },
  { href: "/usuarios", label: "Usuarios", icon: Users, roles: ["admin"] },
];

/** Pedidos de la tienda que todavía nadie atendió. */
function PendingOrders() {
  const query = useQuery({
    queryKey: ["orders", "nuevos"],
    queryFn: () => api.get<AdminOrder[]>("/api/orders?status=nuevo"),
    refetchInterval: 30_000,
  });
  const count = query.data?.length ?? 0;
  if (count === 0) return null;
  return (
    <span className="ml-auto rounded-full bg-huincha-400 px-2 text-xs font-bold text-slate-900 ring-2 ring-acero-700">
      {count}
    </span>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const info = useQuery({
    queryKey: ["store-info"],
    queryFn: () => api.get<StoreSettings>("/api/store/info"),
    staleTime: 5 * 60_000,
  });
  const storeName = info.data?.storeName ?? "Ferretería";

  const current = NAV.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  const forbidden = Boolean(user && current && !current.roles.includes(user.role));

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
    else if (forbidden) router.replace("/panel");
  }, [loading, user, forbidden, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Validando sesión…" />
      </div>
    );
  }

  if (!user || forbidden) return null;

  const sidebar = (
    <div className="flex h-full flex-col bg-acero-700 text-white">
      <div className="px-5 pb-4 pt-5">
        <p className="font-display text-[1.6rem] font-bold leading-tight">{storeName}</p>
        <p className="text-sm text-acero-200">Panel del personal</p>
      </div>

      <nav aria-label="Secciones" className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {NAV.filter((item) => item.roles.includes(user.role)).map((item) => {
          const active = item === current;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-lg px-3 text-base transition-colors lg:min-h-9 lg:text-[0.95rem]",
                active ? "bg-huincha-400 font-semibold text-slate-900" : "text-acero-100 hover:bg-acero-600",
              )}
            >
              <Icon className="h-5 w-5 shrink-0" />
              {item.label}
              {item.href === "/pedidos" ? <PendingOrders /> : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-acero-600 px-3 py-3">
        <div className="px-3 pb-2">
          <p className="truncate font-semibold">{user.name}</p>
          <p className="truncate text-sm text-acero-200">{ROLE_LABELS[user.role]}</p>
        </div>
        <div className="flex gap-1">
          <a
            href="/tienda"
            target="_blank"
            rel="noreferrer"
            className="flex min-h-10 flex-1 items-center gap-2 rounded-lg px-3 text-sm text-acero-100 hover:bg-acero-600"
          >
            <ExternalLink className="h-4 w-4" /> Ver la tienda
          </a>
          <button
            type="button"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
            className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm text-acero-100 hover:bg-acero-600"
          >
            <LogOut className="h-4 w-4" /> Salir
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print hidden w-64 shrink-0 lg:block">
        <div className="fixed inset-y-0 left-0 w-64">{sidebar}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-acero-900/60" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-fade-in">{sidebar}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-2 bg-acero-700 px-3 text-white lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen((value) => !value)}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-acero-600"
            aria-label="Abrir menú"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
          <p className="truncate font-display text-xl font-bold">{storeName}</p>
        </header>

        <main className="mx-auto w-full max-w-[1500px] flex-1 px-3 py-4 sm:px-5 lg:px-7 lg:py-6">{children}</main>
      </div>
    </div>
  );
}
