// berichtBuendel.js — bundles a report from existing PDFs: title page, table of contents with page numbers, the parts (report,
// appendices, sheets) in order, a page number "Seite n von N" in the footer of every page after the title, and one PDF bookmark
// per part (outline, so the viewer's sidebar jumps to each part). Replaces putting such a report
// together by hand.
//
// Fonts: the standard Helvetica of pdf-lib (WinAnsi). Characters outside WinAnsi are replaced (see winAnsi()) instead of throwing.
// Sizes are PDF points (1 pt = 1/72 inch); A4 = 595.28 × 841.89 pt.
//
// 22.12.2026: optional introduction on the title page (text library, textBausteine.js), wrapped to the page width.
//
// In:  {titel, untertitel?, zeilen?, einleitung?, stand?, teile: [{titel, pdf: Uint8Array|ArrayBuffer}]}. Out: berichtBuendeln() → PDF bytes.
//      No DOM; runs in the browser and in Node (pdf-lib is already a dependency).

import { PDFDocument, PDFHexString, PDFName, PDFNumber, StandardFonts, rgb } from 'pdf-lib';

const A4 = /** @type {[number, number]} */ ([595.28, 841.89]);
const RAND = 56.7;   // 20 mm margin, pt

/**
 * Text reduced to what the standard fonts can encode (WinAnsi): typographic quotes and dashes mapped, the rest replaced by "?".
 * @param {unknown} t @returns {string}
 */
export function winAnsi(t) {
  return String(t ?? '')
    .replace(/[‘’‚]/g, "'").replace(/[“”„]/g, '"').replace(/−/g, '-').replace(/\u00A0|\u202F/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-ÿ€–—…•]/g, '?');
}

/** Paragraphs of a text, each encodable. @param {string} t @returns {string[]} */
const winAnsiZeilen = (t) => (String(t || '').trim() ? String(t).trim().split(/\r?\n/).map(winAnsi) : []);

/**
 * Breaks paragraphs at spaces to a width; a single word longer than the line stays whole.
 * @param {string[]} absaetze @param {(z: string) => number} breite @param {number} max same unit as `breite`
 * @returns {string[]} lines ('' = empty line)
 */
export function umbrechen(absaetze, breite, max) {
  /** @type {string[]} */
  const aus = [];
  for (const a of absaetze) {
    let zeile = '';
    for (const wort of a.split(/\s+/).filter(Boolean)) {
      const neu = zeile ? `${zeile} ${wort}` : wort;
      if (zeile && breite(neu) > max) { aus.push(zeile); zeile = wort; } else zeile = neu;
    }
    aus.push(zeile);
  }
  return aus;
}

/**
 * Bundles the report.
 * @param {{titel: string, untertitel?: string, zeilen?: string[], einleitung?: string, stand?: string,
 *   teile: Array<{titel: string, pdf: Uint8Array|ArrayBuffer}>}} e zeilen = further lines on the title page (project, client, office)
 * @returns {Promise<{pdf: Uint8Array, inhalt: Array<{titel: string, seite: number, seiten: number}>, seiten: number}>}
 *   inhalt = start page (1-based, title page = 1) and page count per part
 */
export async function berichtBuendeln({ titel, untertitel, zeilen = [], einleitung = '', stand, teile }) {
  if (!teile?.length) throw new Error('Bericht ohne Teile: mindestens ein PDF angeben');
  const doc = await PDFDocument.create();
  const schrift = await doc.embedFont(StandardFonts.Helvetica);
  const fett = await doc.embedFont(StandardFonts.HelveticaBold);
  // shared helper (105-19): /Lang, /Title, creator; imported dynamically like everywhere (W0-F6, keeps it out of the entry chunk)
  const { pdfLibMetadaten } = await import('../pdfMetadaten.js');
  pdfLibMetadaten(doc, { titel, sprache: 'de-DE' });

  // title page and contents first (empty), so the parts get their final page numbers
  const titelSeite = doc.addPage(A4);
  const inhaltSeite = doc.addPage(A4);
  /** @type {Array<{titel: string, seite: number, seiten: number, ref: any}>} */
  const inhalt = [];
  for (const t of teile) {
    const quelle = await PDFDocument.load(t.pdf, { ignoreEncryption: true });
    const kopien = await doc.copyPages(quelle, quelle.getPageIndices());
    if (!kopien.length) continue;
    const start = doc.getPageCount() + 1;
    kopien.forEach((s) => doc.addPage(s));
    inhalt.push({ titel: t.titel, seite: start, seiten: kopien.length, ref: doc.getPage(start - 1).ref });
  }
  const gesamt = doc.getPageCount();

  // title page
  let y = A4[1] - 260;
  titelSeite.drawText(winAnsi(titel), { x: RAND, y, size: 26, font: fett });
  if (untertitel) { y -= 34; titelSeite.drawText(winAnsi(untertitel), { x: RAND, y, size: 15, font: schrift }); }
  y -= 40;
  for (const z of zeilen) { titelSeite.drawText(winAnsi(z), { x: RAND, y, size: 11, font: schrift }); y -= 17; }
  const absatz = umbrechen(winAnsiZeilen(einleitung), (z) => schrift.widthOfTextAtSize(z, 11), A4[0] - 2 * RAND);
  if (absatz.length) y -= 20;
  // the last lines of the page belong to the date
  if (y - absatz.length * 16 < RAND + 40) throw new Error('Einleitung zu lang für das Titelblatt: bitte kürzen');
  for (const z of absatz) { if (z) titelSeite.drawText(z, { x: RAND, y, size: 11, font: schrift }); y -= 16; }
  if (stand) titelSeite.drawText(winAnsi(`Stand ${stand}`), { x: RAND, y: RAND + 20, size: 10, font: schrift, color: rgb(0.33, 0.33, 0.33) });

  // contents with dotted leaders and page numbers
  inhaltSeite.drawText('Inhalt', { x: RAND, y: A4[1] - RAND - 20, size: 18, font: fett });
  y = A4[1] - RAND - 60;
  const rechts = A4[0] - RAND;
  inhalt.forEach((e, i) => {
    const text = winAnsi(`${i + 1}  ${e.titel}`);
    const nr = String(e.seite);
    const breiteNr = schrift.widthOfTextAtSize(nr, 11);
    inhaltSeite.drawText(text, { x: RAND, y, size: 11, font: schrift });
    const ende = RAND + schrift.widthOfTextAtSize(text, 11) + 6;
    const punkte = '.'.repeat(Math.max(0, Math.floor((rechts - breiteNr - 6 - ende) / schrift.widthOfTextAtSize('.', 11))));
    inhaltSeite.drawText(punkte, { x: ende, y, size: 11, font: schrift, color: rgb(0.6, 0.6, 0.6) });
    inhaltSeite.drawText(nr, { x: rechts - breiteNr, y, size: 11, font: schrift });
    y -= 20;
  });

  // page numbers on every page after the title page
  doc.getPages().forEach((s, i) => {
    if (i === 0) return;
    const text = `Seite ${i + 1} von ${gesamt}`;
    const { width } = s.getSize();
    s.drawText(text, { x: width - RAND - schrift.widthOfTextAtSize(text, 8), y: 20, size: 8, font: schrift, color: rgb(0.33, 0.33, 0.33) });
  });

  bookmarksSetzen(doc, [{ titel: 'Inhalt', ref: inhaltSeite.ref }, ...inhalt]);
  const pdf = await doc.save();
  return { pdf, inhalt: inhalt.map(({ titel: t, seite, seiten }) => ({ titel: t, seite, seiten })), seiten: gesamt };
}

/**
 * Writes a flat PDF outline (bookmarks): one entry per item, jumping to the top of its page. pdf-lib has no outline API, so the
 * dictionaries are built by hand (PDF 32000-1 §12.3.3: /Outlines with /First /Last /Count, items linked by /Prev /Next).
 * @param {import('pdf-lib').PDFDocument} doc
 * @param {Array<{titel: string, ref: any}>} eintraege
 */
function bookmarksSetzen(doc, eintraege) {
  const ctx = doc.context;
  const wurzelRef = ctx.nextRef();
  const refs = eintraege.map(() => ctx.nextRef());
  eintraege.forEach((e, i) => {
    /** @type {Record<string, any>} */
    const d = {
      Title: PDFHexString.fromText(String(e.titel)), Parent: wurzelRef,   // UTF-16BE: umlauts survive in the sidebar
      Dest: ctx.obj([e.ref, PDFName.of('XYZ'), null, null, null]),
    };
    if (i > 0) d.Prev = refs[i - 1];
    if (i < refs.length - 1) d.Next = refs[i + 1];
    ctx.assign(refs[i], ctx.obj(d));
  });
  ctx.assign(wurzelRef, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: PDFNumber.of(refs.length) }));
  doc.catalog.set(PDFName.of('Outlines'), wurzelRef);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}
