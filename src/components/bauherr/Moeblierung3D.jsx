// Moeblierung3D — the client's furniture in 3D inside the released building model (W-1118-22 stage 2, work plan 3.3).
//
// The building is the GLB the BIM studio wrote from its scene (110-05, one truth — no own renderer); the furniture bodies are the
// studio's own (@designer/lib/bauherrMoebel3d.js). Picking and dragging are handed back to MoeblierungAnsicht through the
// callbacks, so the same rules as in the plan apply (grid, walls, neighbours, never out of the room, one undo step per drag).
// The viewer module is imported on demand: the portal chunk carries no three.
//
// In:  url of the GLB, what to show (zustand), the frame of the active storey, the callbacks (held in a ref by the caller, so
//      they may change on every render without restarting WebGL).
// Out: the view; `data-stand` laedt / bereit / fehler for tests. Side effects: one fetch, one WebGL context while mounted.

import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '@core/lib/i18n';
import { flaecheFehler, flaecheLeise, flaecheRuhe } from '@core/lib/portalFlaeche';

/** Height of the view, CSS pixels — taller than the read-only model view: the client works in it. */
const HOEHE_PX = 420;

/**
 * @param {{ url: string, zustand: import('@designer/lib/bauherrMoebel3d').Zustand,
 *   rahmen: {x0: number, y0: number, x1: number, y1: number}|null,
 *   rueckruf: React.MutableRefObject<{ onRunter: (key: string|null, p: {x: number, y: number}|null) => void,
 *     onZiehen: (p: {x: number, y: number}) => void, onHoch: () => void }> }} props
 *   rahmen: plan frame of the active storey in metres — the camera is fitted to it when it changes
 * @returns {React.ReactElement}
 */
export default function Moeblierung3D({ url, zustand, rahmen, rueckruf }) {
  const { t } = useI18n();
  const flaeche = useRef(/** @type {HTMLDivElement|null} */ (null));
  const sicht = useRef(/** @type {Awaited<ReturnType<typeof import('@designer/lib/bauherrMoebel3d').moebel3dStarten>>|null} */ (null));
  const [stand, setStand] = useState(/** @type {'laedt'|'bereit'|'fehler'} */ ('laedt'));

  useEffect(() => {
    const el = flaeche.current;
    if (!el || !url) return undefined;
    let aus = false;
    setStand('laedt');
    (async () => {
      try {
        const [antwort, { moebel3dStarten }] = await Promise.all([fetch(url), import('@designer/lib/bauherrMoebel3d')]);
        if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
        const puffer = await antwort.arrayBuffer();
        if (aus) return;
        const s = await moebel3dStarten(el, puffer, {
          onRunter: (k, p) => rueckruf.current.onRunter(k, p),
          onZiehen: (p) => rueckruf.current.onZiehen(p),
          onHoch: () => rueckruf.current.onHoch(),
        });
        if (aus) { s.beenden(); return; }
        sicht.current = s;
        setStand('bereit');
      } catch (e) {
        // WebGL missing, URL expired, file not a GLB: one plain message, the detail in the console
        console.info('Moeblierung3D:', /** @type {any} */ (e)?.message || e);
        if (!aus) setStand('fehler');
      }
    })();
    return () => {
      aus = true;
      sicht.current?.beenden();
      sicht.current = null;
    };
  }, [url, rueckruf]);

  // camera over the active storey: once when the view is ready and whenever the storey changes
  const rahmenKey = rahmen ? `${rahmen.x0},${rahmen.y0},${rahmen.x1},${rahmen.y1},${zustand.hoehe}` : '';
  useEffect(() => {
    if (stand === 'bereit' && rahmen) sicht.current?.einpassen(rahmen, zustand.hoehe);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refit only when the storey frame changes, not on every drag
  }, [stand, rahmenKey]);

  useEffect(() => {
    if (stand === 'bereit') sicht.current?.zeigen(zustand);
  }, [stand, zustand]);

  return (
    <div className="space-y-1" data-testid="bauherr-moebel-3d" data-stand={stand}>
      <div ref={flaeche} role="application" aria-label={t('Möbel in 3D')}
        className={`relative w-full overflow-hidden rounded-lg ${flaecheRuhe}`} style={{ height: HOEHE_PX, touchAction: 'none' }}>
        {stand === 'laedt' && (
          <p className={`absolute inset-0 flex items-center justify-center text-sm ${flaecheLeise}`}>{t('Gebäudemodell wird geladen …')}</p>
        )}
      </div>
      {stand === 'fehler' ? (
        <p role="alert" className={`rounded-md ${flaecheFehler} px-3 py-2 text-sm`}>{t('Die 3D-Ansicht konnte nicht geladen werden.')}</p>
      ) : (
        <p className={`text-xs ${flaecheLeise}`}>{t('Möbel antippen und ziehen; auf freier Fläche ziehen dreht die Ansicht, zwei Finger zoomen.')}</p>
      )}
    </div>
  );
}
