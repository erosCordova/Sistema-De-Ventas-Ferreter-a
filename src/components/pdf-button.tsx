"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDown } from "lucide-react";
import type { PdfReport } from "@/core/pdf";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";
import { downloadPdf } from "@/lib/pdf-download";
import type { StoreSettings } from "@/lib/store-types";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";

/**
 * Botón «Descargar PDF». `build` arma el reporte al pulsar (puede pedir antes todas las filas);
 * el botón le pone el nombre del negocio y la fecha de emisión.
 */
export function PdfButton({
  filename,
  build,
  disabled,
  label = "Descargar PDF",
  size,
  variant = "outline",
}: {
  filename: string;
  build: () => PdfReport | Promise<PdfReport>;
  disabled?: boolean;
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "outline" | "ghost" | "secondary" | "primary";
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const store = useQuery({ queryKey: ["store-info"], queryFn: () => api.get<StoreSettings>("/api/store/info") });

  async function download() {
    setBusy(true);
    try {
      const report = await build();
      const business = [store.data?.storeName, store.data?.ruc ? `RUC ${store.data.ruc}` : ""].filter(Boolean).join(" · ");
      downloadPdf(filename, { business, ...report, meta: [...(report.meta ?? []), `Emitido el ${dateTime(new Date())}`] });
    } catch (error) {
      toast.error("No se pudo crear el PDF", error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant={variant} size={size} disabled={disabled} loading={busy} onClick={download}>
      {busy ? null : <FileDown aria-hidden className="h-4 w-4" />}
      {label}
    </Button>
  );
}
