"use client";

import { useSyncExternalStore } from "react";
import { buildPdf, type PdfReport } from "@/core/pdf";

/** Arma el PDF en el navegador y lo descarga con el nombre indicado. */
export function downloadPdf(filename: string, report: PdfReport): void {
  const url = URL.createObjectURL(new Blob([buildPdf(report)], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** ¿El equipo deja enviar un archivo PDF a otra aplicación (WhatsApp, correo)? */
export function canSharePdf(): boolean {
  if (typeof navigator === "undefined" || !navigator.canShare) return false;
  return navigator.canShare({ files: [new File([""], "prueba.pdf", { type: "application/pdf" })] });
}

/** Abre el menú «Compartir» del equipo con el PDF adjunto. Cerrar el menú no es un error. */
export async function sharePdf(filename: string, report: PdfReport): Promise<void> {
  const file = new File([buildPdf(report)], filename, { type: "application/pdf" });
  try {
    await navigator.share({ files: [file], title: report.title });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    throw error;
  }
}

const noChanges = () => () => {};

/** En el servidor siempre es «no», así la primera pintura coincide con la del navegador. */
export function useCanSharePdf(): boolean {
  return useSyncExternalStore(noChanges, canSharePdf, () => false);
}
