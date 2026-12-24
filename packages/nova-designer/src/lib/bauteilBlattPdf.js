import { bueroZeile } from "@core/lib/bueroProfil.js";
// bauteilBlattPdf.js — the component sheet of the tab "Bauteilzeichnungen" as a vector PDF (A4 or A3 landscape). Draws the paper
// primitives of @core/lib/bauteil/bauteilBlatt.js blattLayout() — the same list the screen preview draws — with pdf-lib, so plan
// and elevation keep their true scale on paper (1 mm of the layout = 1 mm on the sheet).
//
// Shades: a primitive's `ton` is the share of ink (0 = paper white, 1 = black) and becomes a grey (1 − ton); prints black on white.
// Text: Helvetica (WinAnsi); characters outside WinAnsi are replaced (≤ → <=, − → -), so a title with an odd sign never breaks the PDF.
//
// In:  the layout (blattLayout result) and the PDF metadata (title). Out: bauteilBlattPdf() → Uint8Array, winAnsi(). pdf-lib is
// imported here statically; the tab loads this module dynamically (W0-F6: no PDF library in the start bundle).

import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";

const MM = 72 / 25.4;   // points per millimetre

/** Characters of WinAnsi above 0xFF that Helvetica can draw. */
const WINANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
/** @type {Record<string, string>} */
const ERSATZ = { "≤": "<=", "≥": ">=", "−": "-", "→": "->", "←": "<-", "≈": "~", "⌀": "Ø", " ": " ", " ": " ", " ": " " };

/**
 * Text that Helvetica / WinAnsi can encode: known signs replaced, anything else outside WinAnsi becomes "?".
 * @param {string} s @returns {string}
 */
export function winAnsi(s) {
  return Array.from(String(s ?? "")).map((c) => {
    if (ERSATZ[c] !== undefined) return ERSATZ[c];
    const code = c.codePointAt(0) ?? 63;
    return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || WINANSI_EXTRA.includes(c) ? c : "?";
  }).join("");
}

/**
 * Builds the PDF of one component sheet.
 * @param {{breite: number, hoehe: number, prims: any[]}} layout blattLayout() result, millimetres
 * @param {{titel: string, betreff?: string}} meta PDF title (window title bar) and subject
 * @returns {Promise<Uint8Array>} PDF bytes
 */
export async function bauteilBlattPdf(layout, meta) {
  // the metadata helper is loaded with the PDF (W0-F6: no static import of pdfMetadaten in client sources)
  const { pdfLibMetadaten } = await import("@core/lib/pdfMetadaten.js");
  const doc = await PDFDocument.create();
  pdfLibMetadaten(doc, { titel: meta.titel, betreff: meta.betreff || "Bauteilzeichnung" });
  const seite = doc.addPage([layout.breite * MM, layout.hoehe * MM]);
  const H = layout.hoehe * MM;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fett = await doc.embedFont(StandardFonts.HelveticaBold);
  const tinte = rgb(0.07, 0.07, 0.07);
  const grau = (/** @type {number} */ ton) => { const g = Math.max(0, Math.min(1, 1 - ton)); return rgb(g, g, g); };
  const dash = (/** @type {number[]|undefined} */ d) => (Array.isArray(d) ? d.map((x) => x * MM) : undefined);

  for (const p of layout.prims) {
    if (p.t === "poly") {
      // SVG-like path in points with y down; drawSvgPath maps it with the origin at the top left of the page
      const pfad = p.pts.map((/** @type {number[]} */ q, /** @type {number} */ i) => `${i ? "L" : "M"}${(q[0] * MM).toFixed(2)} ${(q[1] * MM).toFixed(2)}`).join(" ") + " Z";
      const fuell = p.ton != null ? grau(p.ton) : p.papier ? rgb(1, 1, 1) : undefined;
      seite.drawSvgPath(pfad, { x: 0, y: H, color: fuell, borderColor: tinte, borderWidth: Math.max(0.1, p.breite * MM), borderDashArray: dash(p.strich) });
    } else if (p.t === "linie") {
      seite.drawLine({ start: { x: p.a[0] * MM, y: H - p.a[1] * MM }, end: { x: p.b[0] * MM, y: H - p.b[1] * MM },
        thickness: Math.max(0.1, p.breite * MM), color: tinte, dashArray: dash(p.strich) });
    } else if (p.t === "text") {
      const f = p.fett ? fett : font;
      const s = winAnsi(p.text);
      const groesse = p.groesse * MM;
      const w = f.widthOfTextAtSize(s, groesse);
      const versatz = p.anker === "middle" ? w / 2 : p.anker === "end" ? w : 0;
      const farbe = p.warn ? rgb(0.7, 0.15, 0.12) : p.grau ? rgb(0.35, 0.35, 0.35) : tinte;
      if (p.winkel) {
        // turned −90° (SVG sense) = reading upwards: in PDF coordinates +90°; the anchor shifts along the text direction
        const x = p.p[0] * MM, y = H - p.p[1] * MM;
        seite.drawText(s, { x, y: y - versatz, size: groesse, font: f, color: farbe, rotate: degrees(90) });
        continue;
      }
      const x = p.p[0] * MM - versatz, y = H - p.p[1] * MM;
      if (p.papier) seite.drawRectangle({ x: x - 0.6 * MM, y: y - groesse * 0.28, width: w + 1.2 * MM, height: groesse * 1.12, color: rgb(1, 1, 1) });
      seite.drawText(s, { x, y, size: groesse, font: f, color: farbe });
    }
  }
  if (bueroZeile) {
    const {bueroLogo} = await import("@core/lib/bueroDruck.js");
    if (bueroLogo) seite.drawImage(await doc.embedPng(bueroLogo), {x:10*MM,y:MM,width:5*MM,height:5*MM});
    seite.drawText(bueroZeile, {x:17*MM,y:2.5*MM,size:8,font});
  }
  return doc.save();
}
