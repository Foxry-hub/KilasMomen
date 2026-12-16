/**
 * HTML cetak berdasarkan tipe frame untuk iframe `window.print()`.
 * `src` berupa URL gambar hasil final.
 */
function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function defaultPrintSheets(
  packageName: string | null,
  frameType: "STRIP" | "KORAN" | null
): number {
  const packageNumber = packageName?.match(/\bPaket\s+([1-3])\b/i)?.[1];
  if (!packageNumber) return 1;

  if (frameType === "STRIP") return packageNumber === "2" ? 3 : 1;
  if (frameType === "KORAN") return [1, 3, 5][Number(packageNumber) - 1] ?? 1;
  return 1;
}

export function printPageRule(frameType: "STRIP" | "KORAN"): string {
  const pageSize = frameType === "STRIP" ? "4in 6in" : "A4 portrait";
  return `@page { size: ${pageSize}; margin: 0 !important; }`;
}

export function buildPrintHtml(
  src: string,
  frameType: "STRIP" | "KORAN",
  sheets: number
): string {
  const pages = Math.max(1, Math.floor(Number.isFinite(sheets) ? sheets : 1));
  const image = `<img src="${escapeAttr(src)}" alt="" />`;
  const section =
    frameType === "STRIP"
      ? `<section class="print-page strip-sheet"><div class="strip-slot">${image}</div><div class="strip-slot">${image}</div><span class="cut-line"></span></section>`
      : `<section class="print-page koran-sheet">${image}</section>`;
  const body = Array.from({ length: pages }, () => section).join("");
  const pageRule = printPageRule(frameType);
  const pageWidth = frameType === "STRIP" ? "4in" : "210mm";
  const pageHeight = frameType === "STRIP" ? "6in" : "297mm";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  ${pageRule}
  @media print {
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      width: auto !important;
      height: auto !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #fff !important;
    }
    .print-page {
      display: flex;
      position: relative;
      width: ${pageWidth};
      height: ${pageHeight};
      margin: 0;
      padding: 0;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .print-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      max-width: 100% !important;
      max-height: 100% !important;
      object-fit: contain;
    }
    .strip-sheet {
      flex-direction: row;
      width: 4in;
      height: 6in;
    }
    .strip-slot {
      width: 2in;
      height: 6in;
      flex: 0 0 2in;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .cut-line {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      border-left: 1px dashed rgba(0,0,0,0.25);
      pointer-events: none;
    }
    .koran-sheet {
      flex-direction: row;
      width: 210mm;
      height: 297mm;
    }
  }
</style>
</head>
<body>${body}</body>
</html>`;
}
