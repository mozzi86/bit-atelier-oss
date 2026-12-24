// SchritteBearbeiten — the office writes the client's next steps here
// (24.12.2026): sentence, price, state, plan and its points. Stored as
// `Bemusterung` rows with `schritt: true` (bauherrSchritte.js); the release below
// on the page sends them to the client like every other row.
//
// In:  the project's step rows, titles of the project's documents, onGeaendert
//      (reload). Out: the editor. Side effects: create / update / delete of
//      Bemusterung rows through bitApi.

import React, { useState } from 'react';
import { bitApi } from '@core/api/bitApi';
import { englischErgaenzen, useI18n } from '@core/lib/i18n';
import { EN as BAUHERR_RUHIG_EN } from '@core/lib/i18nTeile/bauherr-ruhig.js';
import { SCHRITT_STAENDE, SCHRITT_VORLAGEN } from '@core/lib/bauherrSchritte';
import { flaecheFeld, flaecheFehler, flaecheKarte, flaecheKnopf, flaecheKnopfLeise } from '@core/lib/portalFlaeche';

englischErgaenzen(BAUHERR_RUHIG_EN); // lazy dictionary part, see i18nTeile/index.js

const feld = `w-full rounded-md ${flaecheFeld} px-2 py-1 text-sm`;

/** @param {unknown} s amount as typed ("1.234,50" or "1234.5") @returns {number|null} euro */
export function betragLesen(s) {
  const roh = String(s ?? '').replace(/[€\s]/g, '');
  if (!roh) return null;
  const n = Number(roh.includes(',') ? roh.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(roh) ? roh.replace(/\./g, '') : roh);
  return Number.isFinite(n) ? n : null;
}

/** Points as text, one per line: "BS 1: Bohrung unter dem Haus". @param {unknown} s @returns {{ name: string, text: string }[]} */
export function punkteLesen(s) {
  return String(s ?? '').split('\n').map((z) => z.trim()).filter(Boolean).map((z) => {
    const i = z.indexOf(':');
    return i < 0 ? { name: z, text: '' } : { name: z.slice(0, i).trim(), text: z.slice(i + 1).trim() };
  });
}

/**
 * Form of one step.
 * @param {{ schritt: Record<string, any>, dokumente: string[], busy: boolean, onSpeichern: (w: Record<string, any>) => void, onLoeschen: () => void }} props
 * @returns {React.ReactElement}
 */
function SchrittFormular({ schritt, dokumente, busy, onSpeichern, onLoeschen }) {
  const { t } = useI18n();
  const [w, setW] = useState(() => ({
    gegenstand: '', kurz: '', warum: '', danach: '', stand: 'schaetzung', kosten_titel: '', plan_titel: '', ...schritt,
    kosten: typeof schritt.kosten_brutto === 'number' ? String(schritt.kosten_brutto).replace('.', ',') : '',
    punkteText: (schritt.punkte || []).map((/** @type {any} */ p) => (p.text ? `${p.name}: ${p.text}` : p.name)).join('\n'),
  }));
  /** @param {string} k */
  const setzen = (k) => (/** @type {React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>} */ e) => setW((a) => ({ ...a, [k]: e.target.value }));
  const kostenFalsch = Boolean(String(w.kosten).trim()) && betragLesen(w.kosten) === null;
  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label className="text-xs sm:col-span-2">{t('Titel')}<input className={feld} value={w.gegenstand} onChange={setzen('gegenstand')} /></label>
      <label className="text-xs sm:col-span-2">{t('Ein Satz dazu')}<input className={feld} value={w.kurz} onChange={setzen('kurz')} /></label>
      <label className="text-xs">{t('Kosten brutto (€)')}<input className={feld} inputMode="decimal" value={w.kosten} onChange={setzen('kosten')} aria-invalid={kostenFalsch} /></label>
      <label className="text-xs">{t('Stand')}
        <select className={feld} value={w.stand} onChange={setzen('stand')}>{SCHRITT_STAENDE.map((s) => <option key={s.id} value={s.id}>{t(s.label)}</option>)}</select>
      </label>
      <label className="text-xs">{t('Bezeichnung der Kosten')}<input className={feld} value={w.kosten_titel} placeholder={t('Kosten')} onChange={setzen('kosten_titel')} /></label>
      <label className="text-xs">{t('Plan dazu')}
        <select className={feld} value={w.plan_titel} onChange={setzen('plan_titel')}>
          <option value="">{t('ohne Plan')}</option>
          {dokumente.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <label className="text-xs sm:col-span-2">{t('Wozu?')}<textarea rows={2} className={feld} value={w.warum} onChange={setzen('warum')} /></label>
      <label className="text-xs sm:col-span-2">{t('Wie geht es weiter?')}<textarea rows={2} className={feld} value={w.danach} onChange={setzen('danach')} /></label>
      <label className="text-xs sm:col-span-2">{t('Punkte im Plan (je Zeile „Name: Bedeutung“)')}<textarea rows={3} className={feld} value={w.punkteText} onChange={setzen('punkteText')} /></label>
      <div className="flex gap-2 sm:col-span-2">
        <button type="button" className={`rounded-md ${flaecheKnopf} px-3 py-1.5 text-sm font-medium disabled:opacity-50`} disabled={busy || kostenFalsch || !w.gegenstand.trim()}
          onClick={() => onSpeichern({
            gegenstand: w.gegenstand.trim(), kurz: w.kurz.trim(), warum: w.warum.trim(), danach: w.danach.trim(), stand: w.stand, kosten_titel: w.kosten_titel.trim(),
            plan_titel: w.plan_titel, kosten_brutto: betragLesen(w.kosten), punkte: punkteLesen(w.punkteText),
          })}>{t('Speichern')}</button>
        <button type="button" className="px-2 text-sm underline disabled:opacity-50" disabled={busy} onClick={onLoeschen}>{t('Löschen')}</button>
      </div>
    </div>
  );
}

/**
 * The editor.
 * @param {{ projektId: string, schritte: Record<string, any>[], dokumente: string[], onGeaendert: () => Promise<void> }} props
 * @returns {React.ReactElement}
 */
export default function SchritteBearbeiten({ projektId, schritte, dokumente, onGeaendert }) {
  const { t } = useI18n();
  const [offen, setOffen] = useState('');
  const [busy, setBusy] = useState(false);
  const [fehler, setFehler] = useState('');
  const liste = [...schritte].sort((a, b) => (Number(a.reihenfolge) || 0) - (Number(b.reihenfolge) || 0));
  const naechste = 1 + Math.max(0, ...liste.map((s) => Number(s.reihenfolge) || 0));
  const fehlend = SCHRITT_VORLAGEN.filter((v) => !liste.some((s) => s.gegenstand === v.gegenstand));

  /** @param {() => Promise<unknown>} fn */
  const tun = async (fn) => {
    setBusy(true);
    setFehler('');
    try { await fn(); await onGeaendert(); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); } finally { setBusy(false); }
  };
  /** @param {ReadonlyArray<Readonly<Record<string, any>>>} vorlagen */
  const anlegen = (vorlagen) => tun(async () => {
    for (const [i, v] of vorlagen.entries()) {
      await bitApi.entities.Bemusterung.create({ ...v, punkte: [...(v.punkte || [])], schritt: true, project_id: projektId, reihenfolge: naechste + i });
    }
  });

  return (
    <section aria-labelledby="bz-schritte" className={`space-y-2 rounded-lg ${flaecheKarte} p-3 text-sm`} data-testid="bz-schritte">
      <h3 id="bz-schritte" className="font-semibold">{t('Nächste Schritte für den Bauherrn')}</h3>
      <ol className="space-y-2">
        {liste.map((s) => (
          <li key={s.id} className="border-b border-border pb-2">
            <button type="button" className="w-full text-left font-medium" aria-expanded={offen === s.id} onClick={() => setOffen(offen === s.id ? '' : s.id)}>{s.reihenfolge}. {s.gegenstand}</button>
            {offen === s.id && (
              <SchrittFormular schritt={s} dokumente={dokumente} busy={busy}
                onSpeichern={(w) => tun(async () => { await bitApi.entities.Bemusterung.update(s.id, w); setOffen(''); })}
                onLoeschen={() => { if (window.confirm(t('Diesen Schritt löschen?'))) tun(() => bitApi.entities.Bemusterung.delete(s.id)); }} />
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {fehlend.length > 0 && <button type="button" className={`rounded-md ${flaecheKnopfLeise} px-3 py-1.5 text-sm disabled:opacity-50`} disabled={busy} onClick={() => anlegen(fehlend)}>{t('Übliche Schritte einfügen')}</button>}
        <button type="button" className={`rounded-md ${flaecheKnopfLeise} px-3 py-1.5 text-sm disabled:opacity-50`} disabled={busy} onClick={() => anlegen([{ gegenstand: t('Neuer Schritt'), stand: 'schaetzung' }])}>{t('Schritt hinzufügen')}</button>
      </div>
      {fehler && <p role="alert" className={`rounded-md ${flaecheFehler} px-3 py-2`}>{fehler}</p>}
    </section>
  );
}
