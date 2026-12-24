// planBlaetter.js — the drawings of a released PDF as pictures for the client
// portal (24.12.2026): the client sees plans at once instead of file names.
//
// One PDF gives one sheet per page. The title of a sheet is its largest text
// ("Grundriss Erdgeschoss   M 1:50" → "Grundriss Erdgeschoss"), the group comes
// from that title. pdf.js loads on demand, so the portal chunk stays small.
//
// In:  bytes of a PDF. Out: sheets with a render function. Side effects: the
// pdf.js worker; schliessen() releases it.

/** Groups of the gallery in display order. @type {ReadonlyArray<string>} */
export const GRUPPEN = Object.freeze(['Bilder', 'Grundrisse', 'Ansichten', 'Schnitte', 'Grundstück', 'Weitere Pläne']);

/**
 * Gallery group of a sheet or file title.
 * @param {string} titel
 * @returns {string} one of GRUPPEN
 */
export function planGruppe(titel) {
  const s = String(titel || '').toLowerCase();
  if (/grundriss|geschoss|isometrie/.test(s)) return 'Grundrisse';
  if (/ansicht/.test(s)) return 'Ansichten';
  if (/schnitt/.test(s)) return 'Schnitte';
  if (/lageplan|freianlage|außenanlage|aussenanlage|abstandsfl/.test(s)) return 'Grundstück';
  return 'Weitere Pläne';
}

/**
 * Whether a released document is a drawing the gallery shows. By title: the
 * release carries no kind of document. A development plan is a legal text for
 * the client and stays with the files.
 * @param {Record<string, any>} zeile projection row with titel
 * @returns {boolean}
 */
export function istPlanDatei(zeile) {
  const s = String(zeile?.titel || '').toLowerCase();
  return /\.pdf$/.test(s) && !/bebauungsplan|b-plan|zeitplan|zahlungsplan|terminplan/.test(s)
    && /pl[aä]n|grundriss|ansicht|schnitt/.test(s); // a sheet for the trades named e.g. "Maßzeichnungen" stays with the files
}

/**
 * Title of a sheet from its text items: the largest text, items of that size on
 * one line joined, without the scale.
 * @param {ReadonlyArray<{ str?: string, transform?: number[] }>} items pdf.js text items
 * @returns {string} '' without text
 */
export function blattTitel(items) {
  const mit = (items || []).filter((i) => i?.str?.trim() && Array.isArray(i.transform))
    .map((i) => ({ s: String(i.str), h: Math.hypot(/** @type {number[]} */ (i.transform)[2], /** @type {number[]} */ (i.transform)[3]), y: /** @type {number[]} */ (i.transform)[5] }));
  if (!mit.length) return '';
  const h = Math.max(...mit.map((i) => i.h));
  const erste = mit.find((i) => i.h > h * 0.98);
  return mit.filter((i) => i.h > h * 0.98 && Math.abs(i.y - /** @type {any} */ (erste).y) < h * 0.3).map((i) => i.s).join(' ')
    .replace(/\s+M\s*1\s*:\s*\d+.*$/, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/**
 * Opens a PDF and lists its sheets.
 * @param {ArrayBuffer} bytes
 * @returns {Promise<{ blaetter: { nr: number, titel: string }[], bild: (nr: number, breite_px: number) => Promise<string>, schliessen: () => void }>}
 *   bild: blob URL (JPEG) of a page, breite_px wide — the caller revokes it
 */
export async function planOeffnen(bytes) {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  }
  const aufgabe = pdfjs.getDocument({ data: new Uint8Array(bytes) });
  const doc = await aufgabe.promise;
  const blaetter = [];
  for (let nr = 1; nr <= doc.numPages; nr += 1) {
    const inhalt = await (await doc.getPage(nr)).getTextContent();
    blaetter.push({ nr, titel: blattTitel(/** @type {any} */ (inhalt.items)) });
  }
  return {
    blaetter,
    bild: async (nr, breite_px) => {
      const seite = await doc.getPage(nr);
      const vp = seite.getViewport({ scale: breite_px / seite.getViewport({ scale: 1 }).width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas nicht verfügbar');
      ctx.fillStyle = 'white'; // paper white in both themes: the sheet is drawn for white paper
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await seite.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      const blob = await new Promise((fertig) => { canvas.toBlob(fertig, 'image/jpeg', 0.9); });
      if (!blob) throw new Error('Canvas nicht verfügbar');
      return URL.createObjectURL(/** @type {Blob} */ (blob));
    },
    schliessen: () => { aufgabe.destroy().catch(() => {}); },
  };
}
