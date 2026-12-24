// HausGalerie — pictures and drawings of the house in the client portal
// (24.12.2026). Opens on what the client looks for first; one tap shows a sheet
// large. Files load once from the released rows (onDateiUrl).
//
// In:  released pictures and drawing files, onDateiUrl, children (3D view).
// Out: tabs, thumbnails, a large view. Side effects: one download per file.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '@core/lib/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@core/components/ui/dialog';
import { flaecheKnopf, flaecheKnopfLeise, flaecheLeise, flaecheRuhe, flaecheTitel } from '@core/lib/portalFlaeche';
import { GRUPPEN, planGruppe, planOeffnen } from './planBlaetter';

/** Width of a thumbnail and of the large view, in device pixels of the rendered sheet. */
const KLEIN_PX = 900;
const GROSS_PX = 2600;

/** @typedef {{ id: string, ordnung: string, gruppe: string, titel: string, klein: string, gross: () => Promise<string>, foto: boolean }} Bild */

/** @param {string} titel file title @returns {string} without extension and without a leading order number ("1 Gartenseite.jpg") */
export const ohneEndung = (titel) => String(titel || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^\d{1,2}[ ._-]+(?=\p{L})/u, '');

/**
 * Loads pictures and sheets of the released files.
 * @param {Record<string, any>[]} fotos
 * @param {Record<string, any>[]} plaene
 * @param {((zeile: Record<string, any>) => Promise<string>)|undefined} onDateiUrl
 * @returns {{ bilder: Bild[], laedt: boolean }}
 */
function useBilder(fotos, plaene, onDateiUrl) {
  const [bilder, setBilder] = useState(/** @type {Bild[]} */ ([]));
  const [laedt, setLaedt] = useState(false);
  const url = useRef(onDateiUrl);
  url.current = onDateiUrl;
  // the rows are rebuilt on every render of the parent; only another set of files loads again
  const schluessel = [...fotos, ...plaene].map((z) => `${z.id}:${z.datei || ''}`).join('|');
  const zeilen = useRef({ fotos, plaene });
  zeilen.current = { fotos, plaene };

  useEffect(() => {
    if (!schluessel || !url.current) { setBilder([]); return undefined; }
    let weg = false;
    /** @type {string[]} */
    const urls = [];
    /** @type {(() => void)[]} */
    const offen = [];
    /** @param {Bild[]} neu */
    const dazu = (neu) => { if (!weg) setBilder((b) => [...b, ...neu]); };
    /** @param {Record<string, any>} z @returns {Promise<Blob>} */
    const holen = async (z) => {
      const antwort = await fetch(await /** @type {NonNullable<typeof onDateiUrl>} */ (url.current)(z));
      if (!antwort.ok) throw new Error(String(antwort.status));
      return antwort.blob();
    };
    setBilder([]);
    setLaedt(true);
    (async () => {
      // A file that does not load leaves a gap in the gallery, not an error on the page: it is still in the list of files.
      await Promise.all([
        ...zeilen.current.fotos.map(async (z) => {
          const u = URL.createObjectURL(await holen(z));
          urls.push(u);
          dazu([{ id: z.id, ordnung: String(z.titel), gruppe: 'Bilder', titel: ohneEndung(z.titel), klein: u, gross: async () => u, foto: true }]);
        }),
        ...zeilen.current.plaene.map(async (z) => {
          const pdf = await planOeffnen(await (await holen(z)).arrayBuffer());
          offen.push(pdf.schliessen);
          for (const b of pdf.blaetter) {
            if (weg) return;
            const titel = b.titel || `${ohneEndung(z.titel)} ${b.nr}`;
            const klein = await pdf.bild(b.nr, KLEIN_PX);
            urls.push(klein);
            dazu([{ id: `${z.id}-${b.nr}`, ordnung: `${z.titel} ${b.nr}`, gruppe: planGruppe(titel), titel, klein, gross: () => pdf.bild(b.nr, GROSS_PX), foto: false }]);
          }
        }),
      ].map((p) => p.catch((e) => { console.warn('Bauherrenportal: Datei nicht geladen', e); })));
      if (!weg) setLaedt(false);
    })();
    return () => { weg = true; urls.forEach((u) => URL.revokeObjectURL(u)); offen.forEach((f) => f()); };
  }, [schluessel]);
  return { bilder, laedt };
}

/**
 * Large view of one picture with paging.
 * @param {{ bilder: Bild[], index: number, setIndex: (i: number|null) => void }} props
 * @returns {React.ReactElement}
 */
function Grossansicht({ bilder, index, setIndex }) {
  const { t } = useI18n();
  const [src, setSrc] = useState('');
  const [nah, setNah] = useState(false);
  const bild = bilder[index];
  useEffect(() => {
    let weg = false;
    let eigene = '';
    setSrc(bild.klein);
    setNah(false);
    bild.gross().then((u) => { if (u !== bild.klein) eigene = u; if (weg) { if (eigene) URL.revokeObjectURL(eigene); } else setSrc(u); }).catch(() => {});
    return () => { weg = true; if (eigene) URL.revokeObjectURL(eigene); };
  }, [bild]);
  const blaettern = (/** @type {number} */ d) => setIndex((index + d + bilder.length) % bilder.length);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) setIndex(null); }}>
      <DialogContent className="flex h-[94dvh] w-[96vw] max-w-none flex-col gap-2 p-3" data-testid="bauherr-gross"
        onKeyDown={(e) => { if (e.key === 'ArrowRight') blaettern(1); if (e.key === 'ArrowLeft') blaettern(-1); }}>
        <DialogTitle className="pr-10 text-base">{t(bild.titel)}</DialogTitle>
        <DialogDescription className="sr-only">{t('Antippen vergrößert das Bild.')}</DialogDescription>
        <div className={`min-h-0 flex-1 overflow-auto rounded-lg ${flaecheRuhe}`}>
          <button type="button" className={`block ${nah ? 'w-[220%] cursor-zoom-out' : 'h-full w-full cursor-zoom-in'}`} onClick={() => setNah(!nah)}
            aria-label={nah ? t('Verkleinern') : t('Vergrößern')}>
            <img src={src} alt={t(bild.titel)} className={nah ? 'w-full' : 'mx-auto h-full w-full object-contain'} />
          </button>
        </div>
        {bilder.length > 1 && (
          <div className="flex items-center justify-between gap-2">
            <button type="button" className={`rounded-md ${flaecheKnopfLeise} p-2`} aria-label={t('Zurück')} onClick={() => blaettern(-1)}><ChevronLeft className="h-5 w-5" /></button>
            <span className={`text-sm ${flaecheLeise}`}>{index + 1} / {bilder.length}</span>
            <button type="button" className={`rounded-md ${flaecheKnopfLeise} p-2`} aria-label={t('Weiter')} onClick={() => blaettern(1)}><ChevronRight className="h-5 w-5" /></button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The gallery.
 * @param {{ fotos: Record<string, any>[], plaene: Record<string, any>[], onDateiUrl?: (zeile: Record<string, any>) => Promise<string>,
 *   modell?: React.ReactNode }} props modell: the 3D view, shown as its own tab
 * @returns {React.ReactElement|null}
 */
export default function HausGalerie({ fotos, plaene, onDateiUrl, modell = null }) {
  const { t } = useI18n();
  const { bilder, laedt } = useBilder(fotos, plaene, onDateiUrl);
  const [wahl, setWahl] = useState('');
  const [index, setIndex] = useState(/** @type {number|null} */ (null));
  // pictures count before they are loaded: they open first, the tab must not jump when a drawing is faster
  const gruppen = GRUPPEN.filter((g) => bilder.some((b) => b.gruppe === g) || (g === 'Bilder' && laedt && fotos.length > 0));
  const reiter = [...gruppen, ...(modell ? ['3D'] : [])];
  const aktiv = reiter.includes(wahl) ? wahl : reiter[0] || '';
  // several files finish in any order: files by title (the office can number them), sheets of one file in page order
  const liste = useMemo(() => bilder.filter((b) => b.gruppe === aktiv).sort((a, b) => a.ordnung.localeCompare(b.ordnung, 'de', { numeric: true })), [bilder, aktiv]);
  if (!reiter.length && !laedt) return null;

  return (
    <section aria-labelledby="bh-haus" data-testid="bauherr-haus" className="space-y-3">
      <h2 id="bh-haus" className={`text-xl font-semibold ${flaecheTitel}`}>{t('Das Haus')}</h2>
      {reiter.length > 1 && (
        <div role="tablist" aria-label={t('Das Haus')} className="flex flex-wrap gap-2">
          {reiter.map((g) => (
            <button key={g} type="button" role="tab" aria-selected={g === aktiv} onClick={() => setWahl(g)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ${g === aktiv ? flaecheKnopf : flaecheKnopfLeise}`}>{t(g)}</button>
          ))}
        </div>
      )}
      {aktiv === '3D' ? modell : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {liste.map((b, i) => (
            <li key={b.id} className={b.foto && i === 0 ? 'sm:col-span-2' : ''}>
              <button type="button" onClick={() => setIndex(i)} className="group block w-full text-left" data-testid="bauherr-blatt">
                <img src={b.klein} alt="" className={`w-full rounded-xl border border-border bg-card object-cover transition group-hover:opacity-90 ${b.foto ? 'aspect-[8/5]' : 'aspect-[1.414]'}`} />
                <span className={`mt-1.5 block text-sm font-medium ${flaecheTitel}`}>{t(b.titel)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {laedt && <p className={`text-sm ${flaecheLeise}`}>{t('Pläne werden geladen …')}</p>}
      {index !== null && liste[index] && <Grossansicht bilder={liste} index={index} setIndex={setIndex} />}
    </section>
  );
}
