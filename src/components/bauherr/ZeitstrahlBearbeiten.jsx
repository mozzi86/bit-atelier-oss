// ZeitstrahlBearbeiten — the office keeps the client's timeline here
// (24.12.2026): phases with period, state and points. Stored as `Bemusterung`
// rows (bauherrZeitstrahl.js); the release below on the page sends them.
//
// In:  the project's phase rows, onGeaendert (reload). Out: the editor. Side
//      effects: create / update / delete of Bemusterung rows through bitApi.

import React, { useState } from 'react';
import { bitApi } from '@core/api/bitApi';
import { useI18n } from '@core/lib/i18n';
import { PHASE_STAENDE, PHASEN_VORLAGEN, phasenPunkteLesen, phasenPunkteSchreiben } from '@core/lib/bauherrZeitstrahl';
import { flaecheFeld, flaecheFehler, flaecheKarte, flaecheKnopf, flaecheKnopfLeise } from '@core/lib/portalFlaeche';

const feld = `w-full rounded-md ${flaecheFeld} px-2 py-1 text-sm`;

/**
 * Form of one phase.
 * @param {{ phase: Record<string, any>, busy: boolean, onSpeichern: (w: Record<string, any>) => void, onLoeschen: () => void }} props
 * @returns {React.ReactElement}
 */
function PhasenFormular({ phase, busy, onSpeichern, onLoeschen }) {
  const { t } = useI18n();
  const [w, setW] = useState(() => ({ gegenstand: phase.gegenstand || '', zeit: phase.zeit || '', stand: phase.stand || 'offen', punkte: phasenPunkteSchreiben(phase.punkte) }));
  /** @param {string} k */
  const setzen = (k) => (/** @type {React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>} */ e) => setW((a) => ({ ...a, [k]: e.target.value }));
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label className="text-xs sm:col-span-2">{t('Titel')}<input className={feld} value={w.gegenstand} onChange={setzen('gegenstand')} /></label>
      <label className="text-xs">{t('Zeitraum als Text')}<input className={feld} value={w.zeit} onChange={setzen('zeit')} /></label>
      <label className="text-xs">{t('Stand')}
        <select className={feld} value={w.stand} onChange={setzen('stand')}>{PHASE_STAENDE.map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}</select>
      </label>
      <label className="text-xs sm:col-span-2">{t('Punkte, je Zeile einer: x erledigt, > läuft, - kommt noch, ! dahinter = Meilenstein')}
        <textarea rows={5} className={feld} value={w.punkte} onChange={setzen('punkte')} />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button type="button" className={`rounded-md ${flaecheKnopf} px-3 py-1.5 text-sm font-medium disabled:opacity-50`} disabled={busy || !w.gegenstand.trim()}
          onClick={() => onSpeichern({ gegenstand: w.gegenstand.trim(), zeit: w.zeit.trim(), stand: w.stand, punkte: phasenPunkteLesen(w.punkte) })}>{t('Speichern')}</button>
        <button type="button" className="px-2 text-sm underline disabled:opacity-50" disabled={busy} onClick={onLoeschen}>{t('Löschen')}</button>
      </div>
    </div>
  );
}

/**
 * The editor.
 * @param {{ projektId: string, phasen: Record<string, any>[], onGeaendert: () => Promise<void> }} props
 * @returns {React.ReactElement}
 */
export default function ZeitstrahlBearbeiten({ projektId, phasen, onGeaendert }) {
  const { t } = useI18n();
  const [offen, setOffen] = useState('');
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState('');
  const liste = [...phasen].sort((a, b) => (Number(a.reihenfolge) || 0) - (Number(b.reihenfolge) || 0));
  const naechste = 1 + Math.max(0, ...liste.map((s) => Number(s.reihenfolge) || 0));

  /** @param {() => Promise<unknown>} fn */
  const tun = async (fn) => {
    setBusy(true);
    setFehler('');
    try { await fn(); await onGeaendert(); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); } finally { setBusy(false); }
  };
  /** @param {ReadonlyArray<Readonly<Record<string, any>>>} vorlagen */
  const anlegen = (vorlagen) => tun(async () => {
    for (const [i, v] of vorlagen.entries()) {
      await bitApi.entities.Bemusterung.create({ ...v, punkte: [...(v.punkte || [])], schritt: true, phase: true, project_id: projektId, reihenfolge: naechste + i });
    }
  });

  return (
    <section aria-labelledby="bz-zeitstrahl" className={`space-y-2 rounded-lg ${flaecheKarte} p-3 text-sm`} data-testid="bz-zeitstrahl">
      <h3 id="bz-zeitstrahl" className="font-semibold">{t('Zeitstrahl für den Bauherrn')}</h3>
      <ol className="space-y-2">
        {liste.map((s) => (
          <li key={s.id} className="border-b border-border pb-2">
            <button type="button" className="w-full text-left font-medium" aria-expanded={offen === s.id} onClick={() => setOffen(offen === s.id ? '' : s.id)}>{s.reihenfolge}. {s.gegenstand}</button>
            {offen === s.id && (
              <PhasenFormular phase={s} busy={busy}
                onSpeichern={(w) => tun(async () => { await bitApi.entities.Bemusterung.update(s.id, w); setOffen(''); })}
                onLoeschen={() => { if (window.confirm(t('Diese Phase löschen?'))) tun(() => bitApi.entities.Bemusterung.delete(s.id)); }} />
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {liste.length === 0 && <button type="button" className={`rounded-md ${flaecheKnopfLeise} px-3 py-1.5 text-sm disabled:opacity-50`} disabled={busy} onClick={() => anlegen(PHASEN_VORLAGEN)}>{t('Üblichen Ablauf einfügen')}</button>}
        <button type="button" className={`rounded-md ${flaecheKnopfLeise} px-3 py-1.5 text-sm disabled:opacity-50`} disabled={busy} onClick={() => anlegen([{ gegenstand: t('Neue Phase'), stand: 'offen' }])}>{t('Phase hinzufügen')}</button>
      </div>
      {fehler && <p role="alert" className={`rounded-md ${flaecheFehler} px-3 py-2`}>{fehler}</p>}
    </section>
  );
}
