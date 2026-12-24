// kettenErzeugen.js — makes one document of the chain from the stored records (plan 23.12.2026, part B7). The print buttons of the cards,
// "Alle veralteten neu erzeugen", scripts/dokumentkette.mjs and the harness tool all come through here, so a document is always made from
// the same calculation and always gets a stamp for the state (kettenStand.js).
//
// In:  link id, KettenDaten (stored project, all records loaded), date text. Out: gliedErzeugen() → HTML, figures and the links the document
//      covers; or the reason why it cannot be made here. berichtAngaben() → title page of the report bundle. Pure — no React, no API.

import { ketteNachId } from '@core/lib/dokumentKetten';
import { offenePlatzhalter, platzhalterFuellen } from '@core/lib/druck/textBausteine';
import { befreiungsantragHtml, nachbarbeteiligungHtml } from '@core/lib/druck/vorlagen';
import { ketteRechnen } from './kette.js';
import { kostenseiteHtml } from './kostenseite.js';
import { lvDruckHtml } from './lvDruck.js';
import { ozHinweis } from './sparpakete.js';

/** Why a link cannot be made automatically (German, i18n keys). */
export const OFFEN = Object.freeze({
  pdf: 'Der Bericht bündelt fertige PDF-Dateien: LV und Kostenseite als PDF speichern, dann bündeln.',
  leeresLv: 'Das LV hat keine Positionen.',
});

/**
 * @param {string} id link; a part of another document ("sparpakete", "blaetter") makes that document
 * @param {import('./kette.js').KettenDaten} daten
 * @param {{datum: string}} e date text for the header, e.g. "23.12.2026"
 * @returns {{id: string, html: string, kennzahlen: Record<string, any>, stempelt: string[], offen?: undefined}|{id: string, offen: string}}
 *   stempelt = links this document covers; kennzahlen.brutto = total printed, euros gross
 */
export function gliedErzeugen(id, daten, { datum }) {
  const g = ketteNachId(id);
  if (!g) throw new Error(`Glied der Dokumentkette unbekannt: ${id}`);
  const { projekt } = daten;
  switch (g.erzeugt_mit || g.id) {
    case 'lv': {
      if (!daten.positionen?.length) return { id: 'lv', offen: OFFEN.leeresLv };
      const { entwurf, zuschlaege, preissteigerung, schaetzung } = ketteRechnen(daten);
      return { id: 'lv', html: lvDruckHtml({ projekt, positionen: entwurf.positionen, geaendert: entwurf.geaendert, zuschlaege, preissteigerung, stand: datum, hinweis: ozHinweis(entwurf) }),
        kennzahlen: { brutto: schaetzung.gesamt.brutto }, stempelt: ['lv'] };
    }
    case 'kostenseite': {
      const { entwurf, zuschlaege, preissteigerung, schaetzung } = ketteRechnen(daten);
      return { id: 'kostenseite', html: kostenseiteHtml({ projekt, positionen: entwurf.positionen, staende: daten.staende, zuschlaege, preissteigerung, stand: datum }),
        kennzahlen: { brutto: schaetzung.gesamt.brutto }, stempelt: ['sparpakete', 'blaetter', 'kostenseite'] };
    }
    case 'befreiung': return { id: 'befreiung', html: befreiungsantragHtml({ projekt, datum }), kennzahlen: {}, stempelt: ['befreiung'] };
    case 'nachbarn': return { id: 'nachbarn', html: nachbarbeteiligungHtml({ projekt, datum }), kennzahlen: {}, stempelt: ['nachbarn'] };
    default: return { id: g.id, offen: OFFEN.pdf };
  }
}

/**
 * Title page of the report bundle from the project.
 * @param {any} projekt @param {{datum: string}} e
 * @returns {{titel: string, einleitung: string, zeilen: string[], stand: string, offen: string[]}} offen = placeholders of the introduction without a value
 */
export function berichtAngaben(projekt, { datum }) {
  const einleitung = platzhalterFuellen(String(projekt?.bericht_einleitung || '').trim(), { projekt, datum });
  return { titel: projekt?.name ? `Zwischenbericht – ${projekt.name}` : 'Zwischenbericht', einleitung, zeilen: [projekt?.name, projekt?.client].filter(Boolean).map(String),
    stand: datum, offen: offenePlatzhalter(einleitung) };
}
