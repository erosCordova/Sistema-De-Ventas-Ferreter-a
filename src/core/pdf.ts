/**
 * Generador de PDF para los reportes: A4, tablas que continúan en la hoja siguiente
 * y numeración de páginas. Usa las letras estándar de PDF (Helvetica), así que no
 * incrusta fuentes ni necesita paquetes.
 */

export type PdfColumn = { header: string; /** Ancho relativo. */ width: number; align?: "left" | "right" };

export type PdfSection =
  | { kind: "facts"; title?: string; items: [label: string, value: string][] }
  | { kind: "table"; title?: string; columns: PdfColumn[]; rows: string[][]; empty?: string; totals?: [label: string, value: string][] }
  | { kind: "text"; text: string };

export type PdfReport = {
  title: string;
  /** Nombre del negocio, va arriba del título. */
  business?: string;
  /** Líneas bajo el título: periodo, filtros, fecha de emisión. */
  meta?: string[];
  landscape?: boolean;
  sections: PdfSection[];
};

/* Anchos (en milésimas del tamaño) de los códigos 32–255 de WinAnsi. */
const REGULAR =
  "278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,0,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500"
    .split(",")
    .map(Number);
const BOLD =
  "278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,0,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556"
    .split(",")
    .map(Number);

/* Signos fuera de Latin-1 que WinAnsi guarda entre 0x80 y 0x9F. */
const SPECIAL: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92,
  "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99,
};

/** Convierte el texto a un carácter por byte (WinAnsi). Lo que no existe sale como «?». */
export function toWinAnsi(text: string): string {
  let out = "";
  for (const char of text.normalize("NFC")) {
    const code = char.codePointAt(0)!;
    if ((code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff)) out += char;
    else if (SPECIAL[char] !== undefined) out += String.fromCharCode(SPECIAL[char]);
    else if (/\s/.test(char)) out += " ";
    else if (code === 0x2212) out += "-";
    else out += "?";
  }
  return out;
}

const widthOf = (text: string, size: number, bold: boolean): number => {
  const table = bold ? BOLD : REGULAR;
  let total = 0;
  for (let i = 0; i < text.length; i++) total += table[text.charCodeAt(i) - 32] || 556;
  return (total * size) / 1000;
};

/** Parte un texto (ya en WinAnsi) en líneas que entran en el ancho. */
function wrap(text: string, maxWidth: number, size: number, bold: boolean): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(" ").filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (widthOf(joined, size, bold) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    // Una palabra más ancha que la celda se corta.
    while (word.length > 1 && widthOf(word, size, bold) > maxWidth) {
      let cut = word.length - 1;
      while (cut > 1 && widthOf(word.slice(0, cut), size, bold) > maxWidth) cut--;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

const escapeText = (text: string) => text.replace(/[\\()]/g, "\\$&");
const num = (value: number) => (Math.round(value * 100) / 100).toString();

const MARGIN = 36;
const BODY = 9;
const LEADING = 11.5;
const PADDING = 4;

export function buildPdf(report: PdfReport): Uint8Array<ArrayBuffer> {
  const [pageWidth, pageHeight] = report.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const contentWidth = pageWidth - MARGIN * 2;
  const bottom = MARGIN + 22;
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;

  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = pageHeight - MARGIN;
  };
  const text = (value: string, x: number, baseline: number, size: number, bold = false, gray = 0) => {
    ops.push(`${num(gray)} g BT /${bold ? "F2" : "F1"} ${size} Tf ${num(x)} ${num(baseline)} Td (${escapeText(value)}) Tj ET`);
  };
  const rule = (x: number, at: number, width: number, gray = 0.8) => {
    ops.push(`${num(gray)} G 0.6 w ${num(x)} ${num(at)} m ${num(x + width)} ${num(at)} l S`);
  };
  const ensure = (height: number) => {
    if (y - height < bottom) newPage();
  };
  const paragraph = (value: string, size: number, bold = false, gray = 0) => {
    for (const line of wrap(toWinAnsi(value), contentWidth, size, bold)) {
      ensure(size + 3);
      y -= size + 3;
      text(line, MARGIN, y, size, bold, gray);
    }
  };

  newPage();
  if (report.business) paragraph(report.business, 10, false, 0.35);
  paragraph(report.title, 17, true);
  y -= 4;
  for (const line of report.meta ?? []) paragraph(line, 9, false, 0.35);
  y -= 8;
  rule(MARGIN, y, contentWidth, 0.2);
  y -= 6;

  for (const section of report.sections) {
    if (section.kind === "text") {
      y -= 4;
      paragraph(section.text, BODY, false, 0.25);
      continue;
    }
    if (section.title) {
      // El título no se queda solo al final de la hoja.
      ensure(64);
      y -= 8;
      paragraph(section.title, 11.5, true);
      y -= 3;
    }
    if (section.kind === "facts") {
      for (const [label, value] of section.items) {
        const valueLines = wrap(toWinAnsi(value), contentWidth - 170, BODY, true);
        ensure(valueLines.length * LEADING);
        valueLines.forEach((line, index) => {
          y -= LEADING;
          if (index === 0) text(toWinAnsi(label), MARGIN, y, BODY, false, 0.35);
          text(line, MARGIN + 170, y, BODY, true);
        });
      }
      continue;
    }

    const weight = section.columns.reduce((sum, column) => sum + column.width, 0);
    const widths = section.columns.map((column) => (column.width / weight) * contentWidth);
    const starts = widths.map((_, index) => MARGIN + widths.slice(0, index).reduce((sum, width) => sum + width, 0));

    const layout = (cells: string[], bold: boolean) =>
      section.columns.map((_, index) => wrap(toWinAnsi(cells[index] ?? ""), widths[index] - PADDING * 2, BODY, bold));
    const heightOf = (lines: string[][]) => Math.max(...lines.map((cell) => cell.length)) * LEADING + 5;
    const draw = (lines: string[][], bold: boolean) => {
      lines.forEach((cell, index) => {
        const right = section.columns[index].align === "right";
        cell.forEach((line, row) => {
          const x = right ? starts[index] + widths[index] - PADDING - widthOf(line, BODY, bold) : starts[index] + PADDING;
          text(line, x, y - LEADING * (row + 1) + 1.5, BODY, bold);
        });
      });
      y -= heightOf(lines);
      rule(MARGIN, y, contentWidth, bold ? 0.45 : 0.85);
    };
    const head = layout(section.columns.map((column) => column.header), true);
    const header = () => {
      ops.push(`0.93 g ${num(MARGIN)} ${num(y - heightOf(head))} ${num(contentWidth)} ${num(heightOf(head))} re f`);
      draw(head, true);
    };

    if (section.rows.length === 0) {
      paragraph(section.empty ?? "Sin datos.", BODY, false, 0.35);
      continue;
    }
    ensure(heightOf(head) + 20);
    header();
    for (const row of section.rows) {
      const lines = layout(row, false);
      if (y - heightOf(lines) < bottom) {
        newPage();
        header();
      }
      draw(lines, false);
    }
    for (const [label, value] of section.totals ?? []) {
      ensure(LEADING + 4);
      y -= LEADING + 2;
      const amount = toWinAnsi(value);
      const name = toWinAnsi(label);
      const right = MARGIN + contentWidth - PADDING;
      text(amount, right - widthOf(amount, 10, true), y, 10, true);
      text(name, right - 110 - widthOf(name, 10, false), y, 10, false, 0.25);
    }
  }

  pages.forEach((page, index) => {
    ops = page;
    const label = toWinAnsi(`Página ${index + 1} de ${pages.length}`);
    text(label, pageWidth - MARGIN - widthOf(label, 8, false), MARGIN - 8, 8, false, 0.4);
  });

  // Objetos: 1 catálogo, 2 árbol de páginas, 3 y 4 letras, 5 datos; luego hoja y contenido.
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Title (${escapeText(toWinAnsi(report.title))}) >>`,
  ];
  pages.forEach((page, index) => {
    const stream = page.join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + index * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });

  let file = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets = objects.map((body, index) => {
    const offset = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  const bytes = new Uint8Array(file.length);
  for (let i = 0; i < file.length; i++) bytes[i] = file.charCodeAt(i) & 0xff;
  return bytes;
}
