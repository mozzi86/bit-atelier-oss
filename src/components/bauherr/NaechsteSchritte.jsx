// NaechsteSchritte — what the client can say yes to, one calm card per step
// (24.12.2026): a sentence, the price, a button. Everything else — why, what
// happens next, the plan and its points — opens on request.
//
// In:  released rows (Schritt projections, bauherrSchritte.js), the client's
//      decisions, the released files of the step plans, callbacks.
// Out: the cards. Side effects: only through onRueckmeldung / onDateiUrl.

import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useI18n } from '@core/lib/i18n';
import { schrittFussnote, schrittKnopf, schrittLesen } from '@core/lib/bauherrSchritte';
import { rueckmeldungPruefen } from '@core/lib/bauherrProjektion';
import { flaecheErfolg, flaecheFeld, flaecheFehler, flaecheKarte, flaecheKnopf, flaecheKnopfLeise, flaecheLeise, flaecheRuhe, flaecheTitel } from '@core/lib/portalFlaeche';
import { planOeffnen } from './planBlaetter';

const EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const DATUM = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });

/**
 * First page of the plan that belongs to a step, loaded when the details open.
 * @param {{ zeile: Record<string, any>, titel: string, onDateiUrl: (zeile: Record<string, any>) => Promise<string> }} props
 * @returns {React.ReactElement|null}
 */
function SchrittPlan({ zeile, titel, onDateiUrl }) {
  const { t } = useI18n();
  const [bild, setBild] = useState('');
  const [fehler, setFehler] = useState(false);
  const id = zeile.id;
  useEffect(() => {
    let weg = false;
    let url = '';
    (async () => {
      const antwort = await fetch(await onDateiUrl(zeile));
      if (!antwort.ok) throw new Error(String(antwort.status));
      const pdf = await planOeffnen(await antwort.arrayBuffer());
      try { url = await pdf.bild(1, 1800); } finally { pdf.schliessen(); }
      if (weg) URL.revokeObjectURL(url); else setBild(url);
    })().catch(() => { if (!weg) setFehler(true); });
    return () => { weg = true; if (url) URL.revokeObjectURL(url); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the row object is new on every render, its id is the file
  }, [id]);
  if (fehler) return <p className={`text-sm ${flaecheLeise}`}>{t('Datei nicht verfügbar — bitte später erneut versuchen.')}</p>;
  if (!bild) return <p className={`text-sm ${flaecheLeise}`}>{t('Wird geladen …')}</p>;
  return (
    <a href={bild} target="_blank" rel="noopener noreferrer" className="block">
      <img src={bild} alt={titel} className="w-full rounded-lg border border-border" />
    </a>
  );
}

/**
 * One step.
 * @param {{ zeile: Record<string, any>, entscheidung: Record<string, any>|undefined, vorschau: boolean,
 *   planZeile: Record<string, any>|null, onDateiUrl?: (zeile: Record<string, any>) => Promise<string>,
 *   onRueckmeldung?: (e: { art: string, bezug?: Record<string, any>|null, text?: string }) => Promise<void> }} props
 * @returns {React.ReactElement}
 */
function Schrittkarte({ zeile, entscheidung, vorschau, planZeile, onDateiUrl, onRueckmeldung }) {
  const { t } = useI18n();
  const s = schrittLesen(zeile);
  const [offen, setOffen] = useState(false);
  const [schreiben, setSchreiben] = useState(false);
  const [text, setText] = useState('');
  const [fehler, setFehler] = useState('');
  const [gesendet, setGesendet] = useState(false);
  const [busy, setBusy] = useState(false);
  const zugesagt = entscheidung?.art === 'freigabe';
  const knopf = zeile.entscheidung_offen === true ? schrittKnopf(s.stand) : '';
  const mehr = Boolean(s.warum || s.danach || s.punkte.length || planZeile);
  const wann = Date.parse(entscheidung?.zeitpunkt || entscheidung?.created_date || '');

  /** @param {'freigabe'|'ablehnung'|'frage'} art */
  const senden = async (art) => {
    const e = { art, bezug: zeile, text };
    const p = rueckmeldungPruefen(e, zeile);
    if (!p.ok) { setFehler(t(p.grund || '')); return; }
    setBusy(true);
    setFehler('');
    try {
      await onRueckmeldung?.(e);
      setText('');
      setSchreiben(false);
      if (art !== 'freigabe') setGesendet(true);
    } catch (f) {
      setFehler(String(/** @type {any} */ (f)?.message || f));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`rounded-2xl ${flaecheKarte} p-5`} data-testid="bauherr-schritt">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className={`text-lg font-semibold ${flaecheTitel}`}>{t(s.titel)}</h3>
          {s.kurz && <p className={`mt-0.5 text-sm ${flaecheLeise}`}>{t(s.kurz)}</p>}
        </div>
        {s.kosten_brutto !== null && (
          <p className="text-right">
            <span className={`block text-xl font-semibold tabular-nums ${flaecheTitel}`}>{s.stand === 'angebot' || s.stand === 'beauftragt' ? '' : `${t('ca.')} `}{EURO.format(s.kosten_brutto)}</span>
            <span className={`block text-xs ${flaecheLeise}`}>{t(s.kosten_titel || 'Kosten')}{/MwSt|USt/.test(s.kosten_titel) ? '' : ` · ${t('inkl. MwSt.')}`}</span>{/* the office may state the tax itself, e.g. a fee without VAT */}
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {zugesagt || s.stand === 'beauftragt' || s.stand === 'erledigt' ? (
          <span className={`inline-flex items-center gap-1.5 rounded-full ${flaecheErfolg} px-3 py-1 text-sm font-medium`}>
            <Check className="h-4 w-4" aria-hidden="true" />
            {s.stand === 'erledigt' ? t('Erledigt') : s.stand === 'beauftragt' ? t('Beauftragt') : `${t('Zugesagt')}${Number.isFinite(wann) ? ` · ${DATUM.format(new Date(wann))}` : ''}`}
          </span>
        ) : knopf && (
          <button type="button" className={`rounded-lg ${flaecheKnopf} px-4 py-2 text-sm font-semibold disabled:opacity-50`} disabled={vorschau || busy} onClick={() => senden('freigabe')}>{t(knopf)}</button>
        )}
        {mehr && <button type="button" className={`rounded-lg ${flaecheKnopfLeise} px-4 py-2 text-sm font-medium`} aria-expanded={offen} onClick={() => setOffen(!offen)}>{offen ? t('Weniger') : t('Was bedeutet das?')}</button>}
        {!zugesagt && s.stand !== 'erledigt' && (
          <button type="button" className={`px-2 py-2 text-sm underline underline-offset-4 ${flaecheLeise}`} aria-expanded={schreiben} onClick={() => { setSchreiben(!schreiben); setGesendet(false); }}>
            {s.stand === 'entwurf' ? t('Änderung wünschen') : t('Frage dazu')}
          </button>
        )}
      </div>
      {!zugesagt && knopf && s.stand === 'angebot' && <p className={`mt-2 text-xs ${flaecheLeise}`}>{t(schrittFussnote(s.stand))}</p>}
      {gesendet && <p role="status" className="mt-2 text-sm text-erfolg">{t('Danke, das ist angekommen.')}</p>}

      {schreiben && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm">
            <span className="sr-only">{t('Nachricht')}</span>
            <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={vorschau || busy} placeholder={t('Nachricht')} className={`w-full rounded-lg ${flaecheFeld} px-3 py-2`} />
          </label>
          <button type="button" className={`rounded-lg ${flaecheKnopfLeise} px-4 py-2 text-sm font-medium disabled:opacity-50`} disabled={vorschau || busy || !text.trim()}
            onClick={() => senden(s.stand === 'entwurf' ? 'ablehnung' : 'frage')}>{t('Senden')}</button>
        </div>
      )}
      {fehler && <p role="alert" className={`mt-2 rounded-md ${flaecheFehler} px-3 py-2 text-sm`}>{fehler}</p>}

      {offen && (
        <div className="mt-4 space-y-4 border-t border-border pt-4 text-sm" data-testid="bauherr-schritt-mehr">
          {s.warum && <div><p className="font-medium">{t('Wozu?')}</p><p className={flaecheLeise}>{t(s.warum)}</p></div>}
          {s.danach && <div><p className="font-medium">{t('Wie geht es weiter?')}</p><p className={flaecheLeise}>{t(s.danach)}</p></div>}
          {s.punkte.length > 0 && (
            <dl className="grid gap-2 sm:grid-cols-2">
              {s.punkte.map((p) => <div key={p.name} className={`rounded-lg ${flaecheRuhe} px-3 py-2`}><dt className="font-medium">{p.name}</dt><dd className={flaecheLeise}>{p.text}</dd></div>)}
            </dl>
          )}
          {planZeile && onDateiUrl && <SchrittPlan zeile={planZeile} titel={s.plan_titel} onDateiUrl={onDateiUrl} />}
        </div>
      )}
    </li>
  );
}

/**
 * The section.
 * @param {{ schritte: Record<string, any>[], entscheidungen: Map<string, Record<string, any>>, dokumente: Record<string, any>[], vorschau: boolean,
 *   onDateiUrl?: (zeile: Record<string, any>) => Promise<string>,
 *   onRueckmeldung?: (e: { art: string, bezug?: Record<string, any>|null, text?: string }) => Promise<void> }} props
 *   dokumente: released files, among them the step plans (matched by title)
 * @returns {React.ReactElement|null}
 */
export default function NaechsteSchritte({ schritte, entscheidungen, dokumente, vorschau, onDateiUrl, onRueckmeldung }) {
  const { t } = useI18n();
  if (!schritte.length) return null;
  const liste = [...schritte].sort((a, b) => schrittLesen(a).reihenfolge - schrittLesen(b).reihenfolge);
  return (
    <section aria-labelledby="bh-schritte" data-testid="bauherr-schritte" className="space-y-3">
      <h2 id="bh-schritte" className={`text-xl font-semibold ${flaecheTitel}`}>{t('Als Nächstes')}</h2>
      {/* said once for all estimates, not on every card: a yes must not read like an order (bauherrSchritte.js) */}
      {liste.some((z) => z.entscheidung_offen === true && schrittLesen(z).stand === 'schaetzung') && <p className={`text-sm ${flaecheLeise}`}>{t(schrittFussnote('schaetzung'))}</p>}
      <ol className="space-y-3">
        {liste.map((z) => {
          const plan = schrittLesen(z).plan_titel;
          return (
            <Schrittkarte key={z.id} zeile={z} entscheidung={entscheidungen.get(z.id)} vorschau={vorschau} onDateiUrl={onDateiUrl} onRueckmeldung={onRueckmeldung}
              planZeile={plan ? dokumente.find((d) => d.titel === plan) || null : null} />
          );
        })}
      </ol>
    </section>
  );
}
