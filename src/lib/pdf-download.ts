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
