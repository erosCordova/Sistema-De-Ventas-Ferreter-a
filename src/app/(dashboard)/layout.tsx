"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AdminOrder } from "@/lib/store-types";
import {
  ArrowLeftRight,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  Receipt,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS } from "@/lib/format";
import { cn, Spinner } from "@/components/ui";

const NAV = [
  { href: "/panel", label: "Panel", icon: LayoutDashboard, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/ventas", label: "Ventas", icon: ShoppingCart, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/pedidos", label: "Pedidos", icon: PackageCheck, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/compras", label: "Compras", icon: Truck, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/productos", label: "Productos", icon: Boxes, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/proveedores", label: "Proveedores", icon: Warehouse, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/devoluciones", label: "Devoluciones", icon: ArrowLeftRight, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/caja", label: "Caja", icon: Wallet, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/kardex", label: "Kardex", icon: Receipt, roles: ["admin", "vendedor", "almacenero"] },
  { href: "/tienda-online", label: "Tienda online", icon: Store, roles: ["admin", "almacenero"] },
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
    <span className="ml-auto rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-semibold text-slate-900">
      {count}
    </span>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <Spinner label="Validando sesión…" />
      </div>
    );
  }

  if (!user) return null;

  const items = NAV.filter((item) => item.roles.includes(user.role));

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-300">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500 text-sm font-bold text-white">
          KX
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">KARDEX</p>
          <p className="truncate text-[11px] text-slate-400">Gestión comercial</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                active
                  ? "bg-indigo-600 font-medium text-white shadow-sm"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {item.label}
              {item.href === "/pedidos" ? <PendingOrders /> : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-3">
        <div className="rounded-lg bg-slate-800/60 px-3 py-2.5">
          <p className="truncate text-xs font-medium text-white">{user.name}</p>
          <p className="truncate text-[11px] text-slate-400">{ROLE_LABELS[user.role]}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100">
      <aside className="hidden w-60 shrink-0 lg:block">
        <div className="fixed inset-y-0 left-0 w-60">{sidebar}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 left-0 w-64 animate-fade-in">{sidebar}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen((value) => !value)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Abrir menú"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="hidden text-xs text-slate-500 sm:block">
              Sistema de ventas, inventario y caja
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-3 sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-xs font-medium text-slate-700">{user.name}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                router.replace("/login");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 lg:px-6 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
