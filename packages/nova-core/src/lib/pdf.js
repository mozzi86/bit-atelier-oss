// PDF helpers built on jsPDF + html2canvas (both already in package.json).
// We render a styled HTML "paper" node and rasterise it into a multi-page A4 PDF.
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { dokumentAblegen } from "@core/lib/ablage";

/** Largest canvas side Chromium/Firefox still rasterise (px); a taller canvas comes back blank. */
export const CANVAS_MAX_PX = 32767;

/**
 * Raster scale for html2canvas (72-21): 2 (sharp) as long as the canvas stays below
 * the browser limit, otherwise as large as the limit allows — a report with all
 * findings must not turn into blank pages. Below scale 1 the text gets blurry; the
 * caller limits its rows so that scale 1 is reached (ModelCheck BERICHT_MAX_ZEILEN).
 * @param {number} hoehePx height of the element (CSS px)
 * @returns {number} scale factor (≤ 2)
 */
export function pdfMassstab(hoehePx) {
  const h = Number(hoehePx) || 0;
  if (h <= 0) return 2;
  return Math.min(2, Math.floor(((CANVAS_MAX_PX - 64) / h) * 100) / 100);
}

/**
 * Title and language of a rasterised element (105-19): the pages are app views written in the UI language (t()), so
 * /Lang is the active UI language unless the caller names the content's language.
 * @param {string} filename download file name
 * @param {{titel?: string, sprache?: string}} [opt] titel: default = the file name without ".pdf";
 *   sprache: BCP 47 tag of the content; default = UI language (pdfSpracheAusUi)
 * @returns {Promise<{titel: string, sprache: string}>} async because the helper module is imported dynamically (W0-F6:
 *   a static import put its chunk into the entry's preload map)
 */
export async function elementPdfMetadaten(filename, { titel = "", sprache = "" } = {}) {
  const { pdfSpracheAusUi, pdfTitelAusDateiname } = await import("@core/lib/pdfMetadaten");
  return { titel: titel || pdfTitelAusDateiname(filename), sprache: sprache || pdfSpracheAusUi() };
}

/**
 * Ein DOM-Element als mehrseitiges A4-PDF exportieren.
 *
 * Ablage (26.08.2026): Wird `ablage` übergeben, wird der Export zusätzlich in der
 * Projektablage registriert — im Ordner, den `@core/lib/ordnerBaum.js` für diesen
 * Dokumenttyp bzw. Designer-Reiter vorsieht. Vorher endete jeder Export im
 * Download-Ordner und das Projekt erfuhr nichts davon.
 *
 * Die Ablage ist bewusst NACH `pdf.save()` und fängt ihre Fehler selbst ab: ein
 * Ablage-Problem darf den Export nie kippen — die Datei ist dann beim Nutzer,
 * nur der Nachweis fehlt. Das Ergebnis wird zurückgegeben, damit der Aufrufer
 * dem Nutzer sagen kann, wo es liegt.
 *
 * 71-03 (`alsBytes`): Das Lieferpaket braucht die PDF-BYTES, nicht die Datei
 * im Download-Ordner — mit `alsBytes: true` wird NICHT gespeichert und NICHT
 * abgelegt, sondern `{ bytes }` (Uint8Array, `jsPDF.output('arraybuffer')`)
 * zurückgegeben; das Paket ist dann der Nachweis. Ohne die Option bleibt das
 * Verhalten unverändert.
 *
 * @param {HTMLElement} el
 * @param {string} filename
 * @param {{orientation?: "portrait"|"landscape",
 *          ablage?: {projectId: string, typ?: string, reiter?: string, notiz?: string},
 *          alsBytes?: boolean, titel?: string, sprache?: string}} [opt]
 *   titel (105-19): document title; default = the file name without ".pdf" (underscores as spaces);
 *   sprache (105-19): BCP 47 tag of the content; default = the active UI language (elementPdfMetadaten)
 * @returns {Promise<{abgelegt: boolean, pfad?: Array<string>, grund?: string, bytes?: Uint8Array}|undefined>}
 */
export async function exportElementToPdf(el, filename, { orientation = "portrait", ablage, alsBytes = false, titel = "", sprache = "" } = {}) {
  if (!el) return;
  const canvas = await html2canvas(el, { scale: pdfMassstab(el.scrollHeight), backgroundColor: "#ffffff", useCORS: true, logging: false });
  const img = canvas.toDataURL("image/jpeg", 0.92);
  const pdf = new jsPDF({ orientation, unit: "mm", format: "a4" });
  // 105-19: /Lang and /Title. The rasterised pages are app views in the UI language (translated with t()).
  const { jsPdfMetadaten } = await import("@core/lib/pdfMetadaten"); // W0-F6: dynamic, see elementPdfMetadaten
  jsPdfMetadaten(pdf, await elementPdfMetadaten(filename, { titel, sprache }));
  const pageW = pdf.internal.pageSize.getWidth();
  const { bueroZeile } = await import("./bueroProfil.js");
  const pageH = pdf.internal.pageSize.getHeight() - (bueroZeile ? 8 : 0);
  const imgW = pageW;
  const imgH = (canvas.height * imgW) / canvas.width;
  let heightLeft = imgH;
  let position = 0;
  pdf.addImage(img, "JPEG", 0, position, imgW, imgH);
  heightLeft -= pageH;
  while (heightLeft > 0) {
    position -= pageH;
    pdf.addPage();
    pdf.addImage(img, "JPEG", 0, position, imgW, imgH);
    heightLeft -= pageH;
  }
  if (bueroZeile) {
    for (let i=1; i<=pdf.getNumberOfPages(); i++) {
      pdf.setPage(i);
      pdf.setFillColor(255,255,255);
      pdf.rect(0,pageH,pageW,8,"F");
    }
    (await import("@core/lib/bueroDruck.js")).bueroFuss(pdf);
  }
  if (alsBytes) {
    return { abgelegt: false, bytes: new Uint8Array(pdf.output("arraybuffer")) };
  }
  pdf.save(filename);

  if (!ablage?.projectId) return { abgelegt: false };
  const r = await dokumentAblegen({ ...ablage, name: filename });
  return { abgelegt: r.ok, pfad: r.pfad, grund: r.grund };
}

// Read an uploaded File as a data URL (for storing/previewing imported PDFs).
export function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export const fmtBytes = (n) => {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(n) / Math.log(1024));
  return `${(n / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${u[i]}`;
};
