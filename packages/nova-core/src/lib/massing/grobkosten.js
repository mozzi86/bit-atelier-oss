// grobkosten.js — rough building cost of a massing variant from its BGF (12.12.2026, PLAN-10X stage 2 / V5): the massing studio
// shows it live while the body is dragged, next to GRZ, GFZ, dwellings and parking. Cost groups 300 + 400 net, per m² BGF and type
// of building (@core/lib/bauaufgaben.js), times the cost factor of the standard (sozial … Luxus).
//
// In:  BGF m², the project (Project.bauaufgabe). Out: grobkostenAusBgf(). Pure — no React, no API.
//
// The rates are [ASSUMED] office orientation values 2026 (new build, medium standard, BKI ranges as a guide), not from a price
// database: the tile says "Grobkosten (Annahme)" and the LV / cost estimate replaces them.

import { bauaufgabeAusProjekt } from '@core/lib/bauaufgaben';

/** KG 300 + 400 net per m² BGF, new build, medium standard, euros. [ASSUMED]; null = BGF is no cost basis (bridge). */
export const KG300_400_JE_M2_BGF = Object.freeze(/** @type {Record<string, number|null>} */ ({
  efh: 2400, dhh_rh: 2200, mfh: 2300, buero: 2600, hotel: 3000, schule_kita: 3200, einzelhandel: 1900, krankenhaus: 4200,
  halle: 1100, parkhaus: 900, bahnhof: 4500, flughafen: 5500, bruecke: null, modulbau: 2100,
}));

/**
 * @typedef {object} Grobkosten
 * @property {number|null} netto KG 300 + 400 net, euros (null without a cost basis)
 * @property {number|null} eur_m2 rate used, euros per m² BGF (after the standard factor)
 * @property {string} titel type and standard, for the tile subtitle
 * @property {boolean} angenommen the project has no building task of its own (defaults used)
 * @property {boolean} bestand the measure is not a new build: the rate fits only roughly
 */

/**
 * Rough cost of a variant: BGF × rate of the type × cost factor of the standard.
 * @param {{bgf_m2: number, projekt?: any}} e
 * @returns {Grobkosten}
 */
export function grobkostenAusBgf({ bgf_m2, projekt = null }) {
  const { gebaeudeart, massnahme, standard, angenommen } = bauaufgabeAusProjekt(projekt);
  const basis = KG300_400_JE_M2_BGF[gebaeudeart.id] ?? null;
  const titel = `${gebaeudeart.titel} · ${standard.titel}`;
  const bestand = massnahme.id !== 'neubau';
  if (basis == null || !(bgf_m2 > 0)) return { netto: null, eur_m2: basis == null ? null : Math.round(basis * standard.kostenfaktor), titel, angenommen, bestand };
  const eur_m2 = Math.round(basis * standard.kostenfaktor);
  return { netto: Math.round(bgf_m2 * eur_m2), eur_m2, titel, angenommen, bestand };
}
