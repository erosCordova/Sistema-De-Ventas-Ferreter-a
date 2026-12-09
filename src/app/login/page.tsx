"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { KeyRound, Lock, Mail, ShieldCheck, Wallet } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { Button, Field, Input, cn } from "@/components/ui";
import { API_BASE, ApiError, api } from "@/lib/api";

type HealthResponse = {
  status: string;
  database: { ready: boolean; reachable: boolean; pending: boolean; driver: string; error?: string };
};

/** Texto legible de la URL del backend que está usando el frontend. */
function apiLabel(): string {
  return API_BASE || "este mismo dominio (/api)";
}

function describeBackendProblem(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return `El dominio ${apiLabel()} no tiene una API publicada (404). Falta desplegar el backend en Render o la URL configurada es distinta.`;
    }
    if (error.status === 0) {
      return `No se pudo conectar con ${apiLabel()}. Revisa que el servicio esté en línea.`;
    }
    if (error.status === 503) {
      return `La API respondió 503: la base de datos aún no está lista. Abre ${apiLabel()}/api/health para ver el detalle.`;
    }
    return `La API respondió ${error.status}: ${error.message}`;
  }
  return `No se pudo verificar la API en ${apiLabel()}.`;
}

const DEMO_ACCOUNTS = [
  { role: "Administrador", email: "admin@kardex.pe", password: "admin123" },
  { role: "Vendedor", email: "ventas@kardex.pe", password: "ventas123" },
  { role: "Almacenero", email: "almacen@kardex.pe", password: "almacen123" },
];

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("admin@kardex.pe");
  const [password, setPassword] = useState("admin123");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<HealthResponse>("/api/health"),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const backendReachable = !health.isError && health.data?.database?.reachable === true;
  const backendReady = backendReachable && health.data?.database?.ready === true;
  const backendPending = backendReachable && health.data?.database?.pending === true;
  const backendProblem = health.isError ? describeBackendProblem(health.error) : null;

  useEffect(() => {
    if (!loading && user) router.replace("/panel");
  }, [loading, user, router]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const session = await login(email.trim().toLowerCase(), password);
      toast.success(`Bienvenido, ${session.name}`, "Sesión iniciada correctamente");
      router.replace("/panel");
    } catch (caught) {
      const message =
        caught instanceof ApiError && [0, 404, 503].includes(caught.status)
          ? describeBackendProblem(caught)
          : caught instanceof Error
            ? caught.message
            : "No se pudo iniciar sesión";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="relative flex flex-1 flex-col justify-between overflow-hidden bg-slate-900 px-8 py-10 text-white lg:px-14 lg:py-14">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />

        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500 text-base font-bold">
              KX
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight">KARDEX</p>
              <p className="text-xs text-slate-400">Sistema de Gestión Comercial</p>
            </div>
          </div>

          <h1 className="mt-12 max-w-md text-3xl font-semibold leading-tight lg:text-4xl">
            Controla ventas, compras e inventario en un solo lugar.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            ERP ligero para distribuidoras y ferreterías: boletas con IGV, costo promedio
            ponderado, Kardex valorizado, caja por método de pago y devoluciones con trazabilidad.
          </p>

          <div className="mt-10 grid max-w-lg gap-3 sm:grid-cols-3">
            {[
              { icon: Wallet, title: "Caja", text: "Ingresos y egresos por método" },
              { icon: ShieldCheck, title: "Roles", text: "Admin, vendedor y almacén" },
              { icon: KeyRound, title: "JWT", text: "API REST protegida" },
            ].map((feature) => (
              <div
                key={feature.title}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 backdrop-blur"
              >
                <feature.icon className="h-4 w-4 text-indigo-300" />
                <p className="mt-2 text-xs font-semibold">{feature.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{feature.text}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative mt-12 text-[11px] text-slate-500">
          PostgreSQL · Drizzle ORM · Next.js · API REST con autenticación por roles
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-slate-50 px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5">
            <h2 className="text-lg font-semibold text-slate-900">Iniciar sesión</h2>
            <p className="mt-1 text-xs text-slate-500">
              Ingresa con tu cuenta para acceder al sistema.
            </p>

            {!health.isLoading && backendPending ? (
              <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-900">
                <p className="font-semibold">Preparando la base de datos…</p>
                <p className="mt-0.5">
                  Se están creando las tablas y los datos de demostración. Espera unos segundos y
                  vuelve a intentar.
                </p>
              </div>
            ) : null}

            {!health.isLoading && !backendReachable ? (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                <p className="font-semibold">El backend no está disponible</p>
                <p className="mt-0.5">{backendProblem}</p>
                {health.data?.database?.error ? (
                  <p className="mt-1 break-words font-mono text-[10px] text-amber-800/80">
                    {health.data.database.error}
                  </p>
                ) : null}
                <p className="mt-1 text-[10px] text-amber-700">
                  En el plan gratuito de Render el servicio se suspende sin tráfico: el primer
                  acceso puede tardar hasta un minuto.
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => health.refetch()}
                    className="rounded-md bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-700"
                  >
                    Reintentar
                  </button>
                  <span className="break-all font-mono text-[10px] text-amber-700">{apiLabel()}</span>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <Field label="Correo corporativo">
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="pl-9"
                    placeholder="usuario@kardex.pe"
                  />
                </div>
              </Field>

              <Field label="Contraseña">
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pl-9"
                    placeholder="••••••••"
                  />
                </div>
              </Field>

              {error ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              ) : null}

              <Button type="submit" className="w-full" loading={submitting} size="lg">
                Entrar al sistema
              </Button>
            </form>

            <div className="mt-6 border-t border-slate-100 pt-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Accesos de demostración
              </p>
              <div className="mt-2 space-y-1.5">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    onClick={() => {
                      setEmail(account.email);
                      setPassword(account.password);
                      setError(null);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition",
                      email === account.email
                        ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50",
                    )}
                  >
                    <span className="font-medium">{account.role}</span>
                    <span className="font-mono text-[11px]">{account.email}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            Las credenciales demo se crean automáticamente con los datos de ejemplo.
          </p>
          <p className="mt-1 text-center font-mono text-[10px] text-slate-400">API: {apiLabel()}</p>
        </div>
      </div>
    </div>
  );
}
