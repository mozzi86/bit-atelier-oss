// NachrichtKarte — after a release: the finished message to the client that says
// what is new (24.12.2026). The office can change the text; one click opens it
// in the mail program or in WhatsApp. The app itself sends nothing.
//
// In:  the collected differences, greeting, project, onFertig (message done).
// Out: the card. Side effects: stores the recipients on the office's Project row
//      (`portal_empfaenger`, never part of a client projection), clipboard.

import React, { useState } from 'react';
import { bitApi } from '@core/api/bitApi';
import { useI18n } from '@core/lib/i18n';
import { empfaengerLesen, mailLink, nachrichtText } from '@core/lib/bauherrNeuigkeiten';
import { flaecheFeld, flaecheFehler, flaecheKarte, flaecheKnopf, flaecheKnopfLeise, flaecheWhatsapp } from '@core/lib/portalFlaeche';

/**
 * The card. Give it a key that changes with the differences, so the text is written anew.
 * @param {{ neuigkeiten: import('@core/lib/bauherrNeuigkeiten').Neuigkeit[], hinweis: string, projekt: Record<string, any>, onFertig: () => void }} props
 * @returns {React.ReactElement}
 */
export default function NachrichtKarte({ neuigkeiten, hinweis, projekt, onFertig }) {
  const { t } = useI18n();
  const [start] = useState(() => nachrichtText({ neuigkeiten, hinweis, projekt: projekt.name || '', link: window.location.origin }));
  const [text, setText] = useState(start.text);
  const [an, setAn] = useState(String(projekt.portal_empfaenger || ''));
  const [gemerkt, setGemerkt] = useState(String(projekt.portal_empfaenger || ''));
  const [kopiert, setKopiert] = useState(false);
  const [fehler, setFehler] = useState('');
  const adressen = empfaengerLesen(an);

  const merken = async () => {
    const wert = adressen.join(', ');
    if (wert === gemerkt) return;
    try { await bitApi.entities.Project.update(projekt.id, { portal_empfaenger: wert }); setGemerkt(wert); setFehler(''); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); }
  };
  const kopieren = async () => {
    try { await navigator.clipboard.writeText(text); setKopiert(true); } catch (e) { setFehler(String(/** @type {any} */ (e)?.message || e)); }
  };

  return (
    <section aria-labelledby="bz-nachricht" className={`space-y-2 rounded-lg ${flaecheKarte} p-3 text-sm`} data-testid="bz-nachricht">
      <h3 id="bz-nachricht" className="font-semibold">{t('Nachricht an die Bauherren')}</h3>
      <label className="block text-xs">{t('An (E-Mail-Adressen, mit Komma getrennt)')}
        <input className={`w-full rounded-md ${flaecheFeld} px-2 py-1 text-sm`} value={an} onChange={(e) => setAn(e.target.value)} onBlur={merken} />
      </label>
      <label className="block text-xs">{t('Text')}
        <textarea rows={12} className={`w-full rounded-md ${flaecheFeld} px-2 py-1 text-sm`} value={text} onChange={(e) => { setText(e.target.value); setKopiert(false); }} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {adressen.length > 0
          ? <a className={`rounded-md ${flaecheKnopf} px-3 py-1.5 font-medium`} href={mailLink(adressen, start.betreff, text)}>{t('Im Mailprogramm öffnen')}</a>
          : <span className="text-xs text-muted-foreground">{t('Für die E-Mail fehlt noch eine Adresse.')}</span>}
        <a className={`rounded-md ${flaecheWhatsapp} px-3 py-1.5 font-medium`} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">{t('Per WhatsApp senden')}</a>
        <button type="button" className={`rounded-md ${flaecheKnopfLeise} px-3 py-1.5`} onClick={kopieren}>{kopiert ? t('Kopiert') : t('Text kopieren')}</button>
        <button type="button" className="px-2 underline" onClick={onFertig}>{t('Erledigt')}</button>
      </div>
      {fehler && <p role="alert" className={`rounded-md ${flaecheFehler} px-3 py-2`}>{fehler}</p>}
    </section>
  );
}
