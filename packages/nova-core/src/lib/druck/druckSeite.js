import { bueroZeile } from "../bueroProfil.js";
// druckSeite.js — the shared frame of the printable client documents (cost estimate + LV, client cost page, exemption request,
// neighbour sheet): one self-contained HTML document, A4 portrait, wrapped text (an office export once cut long
// texts in narrow table cells, so nothing here has a fixed cell height or nowrap on text),
// table headers repeated per page, rows not split. The browser prints it to PDF; no PDF library needed.
//
// Document text is German (it goes to German clients and authorities); placeholders in [eckigen Klammern] are highlighted so a
// draft never goes out unfilled.
//
// In: title, body HTML. Out: esc(), eur(), eurCent(), zahlText(), platzhalter(), druckDokument(), druckFensterOeffnen(),
// druckFensterVorbereiten() (the last two: browser only).

/**
 * HTML-escapes a value; null/undefined → ''.
 * @param {unknown} v @returns {string}
 */
export const esc = (v) => (v == null ? '' : String(v).replace(/[&<>"']/g, (c) => /** @type {Record<string,string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));

/**
 * Euros, rounded to whole euros, German format ("12.345 €"); not a number → ''.
 * @param {unknown} v euros @returns {string}
 */
export const eur = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${Math.round(v).toLocaleString('de-DE')} €` : '');

/**
 * Euros with cents, German format ("1,45 €"): unit prices and totals that have to add up; not a number → ''.
 * @param {unknown} v euros @returns {string}
 */
export const eurCent = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €` : '');

/**
 * A quantity in German format with up to 2 decimals, trailing zeros dropped ("12,5"); not a number → escaped text.
 * @param {unknown} v @returns {string}
 */
export const zahlText = (v) => (typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('de-DE', { maximumFractionDigits: 2 }) : esc(v));

/**
 * Escapes text and highlights every [placeholder] (yellow mark), so unresolved spots are visible in the printed draft.
 * @param {unknown} t @returns {string}
 */
export const platzhalter = (t) => esc(t).replace(/\[([^\]]+)\]/g, '<mark>[$1]</mark>');

const CSS = `@page{size:A4;margin:15mm 14mm 14mm}
body{font:10pt/1.4 "Segoe UI",Arial,sans-serif;color:#111;margin:0}
h1{font-size:18pt;margin:0 0 3px}h2{font-size:13pt;margin:16px 0 6px;break-after:avoid}h3{font-size:11pt;margin:12px 0 4px;break-after:avoid}
.meta{color:#555;font-size:9pt;margin-bottom:10px}
table{border-collapse:collapse;width:100%;margin-bottom:8px}
th{font-weight:600;text-align:left;border-bottom:1.2px solid #111;padding:4px 6px 4px 0;font-size:9pt;color:#444}
td{border-bottom:.5px solid #ccc;padding:4px 6px 4px 0;vertical-align:top}
td.r,th.r{text-align:right;white-space:nowrap}
tr{break-inside:avoid}thead{display:table-header-group}
tr.sum td{font-weight:700;border-bottom:1.2px solid #111}
tr.gew td{background:#efefec;font-weight:700;padding-top:6px}
.oz{white-space:nowrap;color:#444;width:4.2em}
.hinweis{color:#555;font-size:8.5pt;margin-top:6px}
.gut{color:#1a7f37}.schlecht{color:#b42318}
.kasten{border:1px solid #111;padding:6px 8px;margin-bottom:12px}
mark{background:#fff3a0}
.unterschrift td{height:2.4em}
figure{margin:8px 0;break-inside:avoid}figure svg{max-width:100%;height:auto}figcaption{font-size:9pt;color:#444}`;

/**
 * A complete printable HTML document.
 * @param {{titel: string, inhalt: string, sprache?: string}} e titel = <title> and file name in the print dialog; inhalt = body HTML
 * @returns {string}
 */
export function druckDokument({ titel, inhalt, sprache = 'de' }) {
  const kopf = bueroZeile ? `<header style="display:flex;align-items:center;gap:3mm;border-bottom:1pt solid #10b981;padding-bottom:2mm;margin-bottom:4mm"><img width="42" height="42" alt="BIT" src="${esc(new URL(import.meta.env.BASE_URL + 'icons/icon-192.png', document.baseURI).href)}"><b>BIT-Atelier · ${esc(bueroZeile)}</b></header>` : '';
  return `<!DOCTYPE html><html lang="${esc(sprache)}"><head><meta charset="utf-8"><title>${esc(titel)}</title><style>${CSS}</style></head><body>${kopf}${inhalt}</body></html>`;
}

/**
 * Opens a document in a new browser window and starts the print dialog (→ "Als PDF speichern"). Browser only.
 * @param {string} html complete document (druckDokument)
 * @returns {boolean} false when the pop-up was blocked
 */
export function druckFensterOeffnen(html) {
  const f = druckFensterVorbereiten();
  f?.zeigen(html);
  return Boolean(f);
}

/** How often the print window is asked whether the document is there, and for how long, ms. */
const DRUCK_TAKT = 100, DRUCK_FRIST = 60000;

/**
 * Starts the print dialog as soon as the window shows the document. It asks at intervals: a load listener attached to the empty start page
 * is gone once location.replace() has changed the page, so it never fires (measured in Chromium, 23.12.2026).
 * @param {Window} w @param {string} url
 */
function druckenSobaldDa(w, url) {
  const ende = Date.now() + DRUCK_FRIST;
  const uhr = setInterval(() => {
    if (w.closed || Date.now() > ende) { clearInterval(uhr); return; }
    let da = false;
    try { da = w.location.href === url && w.document.readyState === 'complete'; } catch { /* not readable while the page changes */ }
    if (!da) return;
    clearInterval(uhr); // before print(): the dialog holds this window up, too
    w.focus(); w.print();
  }, DRUCK_TAKT);
}

/**
 * Opens the empty print window at once and fills it later: a browser only allows a new window directly in the click, not after the input
 * was saved. Browser only.
 * @returns {{zeigen: (html: string) => void, schliessen: () => void}|null} null when the pop-up was blocked
 */
export function druckFensterVorbereiten() {
  if (typeof window === 'undefined') return null;
  const w = window.open('', '_blank');
  if (!w) return null;
  return {
    zeigen(html) {
      // a Blob URL instead of document.write: the document is ours and escaped, but this keeps it out of the opener's context
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      w.location.replace(url);
      druckenSobaldDa(w, url);
      setTimeout(() => URL.revokeObjectURL(url), DRUCK_FRIST);   // the window has loaded it by then
    },
    schliessen: () => w.close(),
  };
}
