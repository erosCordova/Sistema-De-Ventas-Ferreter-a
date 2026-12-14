"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/toast";
import { PortalCanvas } from "@/components/fx/portal-canvas";
import { Button, Field, Input } from "@/components/ui";
import { ApiError, api } from "@/lib/api";

type HealthResponse = {
  status: string;
  database: { ready: boolean; reachable: boolean; pending: boolean; driver: string; error?: string };
};

function describeBackendProblem(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return "El servicio de acceso no está disponible en este momento. El sistema volverá a comprobar la conexión.";
    }
    if (error.status === 0) {
      return "No se pudo conectar con el servidor. Estamos intentando restablecer la conexión automáticamente.";
    }
    if (error.status === 503) {
      return "La base de datos todavía se está preparando. El sistema seguirá comprobando la conexión.";
    }
    return `No se pudo comprobar el servicio (error ${error.status}).`;
  }
  return "No se pudo comprobar la conexión. El sistema volverá a intentarlo automáticamente.";
}

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get<HealthResponse>("/api/health"),
    retry: (failureCount, caught) =>
      caught instanceof ApiError && [0, 503].includes(caught.status) && failureCount < 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (query) =>
      query.state.fetchStatus === "idle" &&
      (query.state.status === "error" || query.state.data?.database?.ready !== true)
        ? 5000
        : false,
    refetchIntervalInBackground: false,
  });

  const backendReachable = !health.isError && health.data?.database?.reachable === true;
  const backendReady = backendReachable && health.data?.database?.ready === true;
  const backendPending = backendReachable && !backendReady;
  const backendProblem = health.isError ? describeBackendProblem(health.error) : null;

  useEffect(() => {
    if (!loading && user) router.replace("/panel");
  }, [loading, user, router]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (!backendReady) {
      setError("El sistema todavía está estableciendo la conexión. Espera a que esté disponible e inténtalo otra vez.");
      void health.refetch();
      return;
    }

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
      if (caught instanceof ApiError && [0, 503].includes(caught.status)) {
        void health.refetch();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-black">
      <div aria-hidden className="aurora pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-[min(125vw,920px)] w-[min(125vw,920px)] shrink-0">
          <PortalCanvas intensity={0.8} />
        </div>
      </div>
      <div aria-hidden className="vignette pointer-events-none absolute inset-0" />

      <main className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="rounded-xl border border-slate-200 bg-black/70 p-6 backdrop-blur-md">
            <h1 className="display-title text-4xl">
              Ingreso <span className="outline-text block">del personal</span>
            </h1>
            <p className="mt-3 text-sm text-slate-500">Solo para quienes trabajan en la tienda.</p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <Field label="Correo">
                <Input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field label="Contraseña">
                <Input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>

              {error ? (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-600">
                  {error}
                </p>
              ) : null}
              {!error && backendProblem ? (
                <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
                  {backendProblem}
                </p>
              ) : null}

              <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={!backendReady}>
                {backendReady ? "Ingresar" : backendPending ? "Preparando el sistema…" : "Conectando…"}
              </Button>
            </form>
          </div>

          <p className="mt-4 text-center">
            <Link href="/tienda" className="micro-label inline-flex min-h-11 items-center text-white underline underline-offset-4">
              Volver a la tienda
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
