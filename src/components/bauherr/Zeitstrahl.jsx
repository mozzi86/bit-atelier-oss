// Zeitstrahl — the way from the design to the finished house (24.12.2026): one
// line of phases, the one the project stands in is marked and open, below it the
// next milestones. A tap on another phase shows its points.
//
// In:  released rows (bauherrZeitstrahl.js). Out: the section, or null without
//      phases. No side effects.

import React, { useState } from 'react';
import { Check, Flag } from 'lucide-react';
import { useI18n } from '@core/lib/i18n';
import { zeitstrahl } from '@core/lib/bauherrZeitstrahl';
import { flaecheKarte, flaecheLeise, flaecheRuhe, flaecheTitel } from '@core/lib/portalFlaeche';

/**
 * Mark of a phase or point; the state is also said in words for screen readers.
 * @param {{ stand: string, gross?: boolean }} props @returns {React.ReactElement}
 */
function Marke({ stand, gross = false }) {
  const { t } = useI18n();
  const mass = gross ? 'h-7 w-7' : 'h-4 w-4';
  const art = stand === 'erledigt' ? 'border-brand bg-brand text-brand-foreground' : stand === 'aktuell' ? 'border-brand bg-card' : 'border-input bg-card';
  return (
    <span className={`relative z-10 inline-flex ${mass} shrink-0 items-center justify-center rounded-full border-2 ${art}`}>
      {stand === 'erledigt' && <Check className={gross ? 'h-4 w-4' : 'h-3 w-3'} aria-hidden="true" />}
      {stand === 'aktuell' && <span className={`rounded-full bg-brand ${gross ? 'h-3 w-3' : 'h-1.5 w-1.5'}`} aria-hidden="true" />}
      <span className="sr-only">{stand === 'erledigt' ? t('Erledigt') : stand === 'aktuell' ? t('Läuft gerade') : t('Kommt noch')}</span>
    </span>
  );
}

/** Points of one phase. @param {{ phase: import('@core/lib/bauherrZeitstrahl').Phase }} props @returns {React.ReactElement} */
function Punkte({ phase }) {
  const { t } = useI18n();
  return (
    <ul className="space-y-2.5 text-sm">
      {phase.punkte.map((p, i) => (
        <li key={i} className="flex items-start gap-2.5">
          <span className="mt-0.5"><Marke stand={p.stand} /></span>
          <span className="min-w-0">
            <span className={p.meilenstein ? 'font-semibold' : ''}>{t(p.name)}</span>
            {p.text && <span className={`block ${flaecheLeise}`}>{t(p.text)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The section.
 * @param {{ zeilen: Record<string, any>[] }} props released phase rows
 * @returns {React.ReactElement|null}
 */
export default function Zeitstrahl({ zeilen }) {
  const { t } = useI18n();
  const { phasen, aktuell, meilensteine } = zeitstrahl(zeilen);
  const [gewaehlt, setGewaehlt] = useState(/** @type {number|null} */ (null));
  if (!phasen.length) return null;
  const offen = gewaehlt !== null && gewaehlt < phasen.length ? gewaehlt : Math.max(0, aktuell);
  return (
    <section aria-labelledby="bh-zeitstrahl" data-testid="bauherr-zeitstrahl" className="space-y-4">
      <h2 id="bh-zeitstrahl" className={`text-xl font-semibold ${flaecheTitel}`}>{t('Wo wir stehen')}</h2>
      <div className={`rounded-2xl ${flaecheKarte} p-5`}>
        {/* phone: phases below each other with the open one's points in place; wider: one horizontal line, points below it */}
        <ol className="sm:flex">
          {phasen.map((p, i) => (
            <li key={i} className="relative pb-4 last:pb-0 sm:flex-1 sm:pb-0" aria-current={i === aktuell ? 'step' : undefined}>
              {i < phasen.length - 1 && (
                <span aria-hidden="true" className={`absolute bottom-0 left-[13px] top-7 w-0.5 sm:bottom-auto sm:left-1/2 sm:top-[13px] sm:h-0.5 sm:w-full ${p.stand === 'erledigt' ? 'bg-brand' : 'bg-border'}`} />
              )}
              <button type="button" aria-expanded={i === offen} onClick={() => setGewaehlt(i)}
                className="flex w-full items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-col sm:items-center sm:gap-2 sm:text-center">
                <Marke stand={p.stand} gross />
                <span className="min-w-0 pt-0.5 sm:pt-0">
                  <span className={`block text-sm sm:text-xs lg:text-sm ${i === offen ? 'font-semibold' : 'font-medium'} ${i === offen ? flaecheTitel : flaecheLeise}`}>{t(p.titel)}</span>
                  {i === aktuell && <span className="mt-1 inline-block rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-brand-foreground">{t('Hier sind wir')}</span>}
                </span>
              </button>
              {i === offen && (
                <div className="ml-10 mt-2 space-y-2 sm:hidden">
                  {p.zeit && <p className={`text-sm ${flaecheLeise}`}>{p.zeit}</p>}
                  <Punkte phase={p} />
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="mt-5 hidden border-t border-border pt-4 sm:block" data-testid="bauherr-phase">
          <p className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4"><span className={`font-semibold ${flaecheTitel}`}>{t(phasen[offen].titel)}</span><span className={`text-sm ${flaecheLeise}`}>{phasen[offen].zeit}</span></p>
          <Punkte phase={phasen[offen]} />
        </div>
      </div>
      {meilensteine.length > 0 && (
        <div data-testid="bauherr-meilensteine">
          <h3 className={`mb-2 text-sm font-medium ${flaecheLeise}`}>{t('Die nächsten Meilensteine')}</h3>
          <ol className="grid gap-2 sm:grid-cols-3">
            {meilensteine.map((m, i) => (
              <li key={i} className={`flex items-start gap-2.5 rounded-xl ${flaecheRuhe} px-4 py-3 text-sm`}>
                <Flag className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                <span><span className="block font-semibold">{t(m.name)}</span>{m.text && <span className={flaecheLeise}>{t(m.text)}</span>}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
