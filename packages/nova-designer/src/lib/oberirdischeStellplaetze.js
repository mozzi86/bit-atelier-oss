// Plan 2030 A5 — test fit of above-ground parking on a rectangular field of the plot, with live counts against the
// parking demand (Stellplatzschlüssel × dwellings, tiefgarage.stellplatzNachweis).
//
// In:  field length and width (m), blocked strips across the field (m, e.g. a service line or easement), trees every
//      n stalls, dwellings, parking key, garage stalls.
// Out: rows with stall counts, aisles, trees, the total and the proof (pass | warn | offen — never fail).
//
// Geometry: stalls at 90° along the length, 2.50 × 5.00 m, aisle 6.00 m [ASSUMED GaStellV Bayern §4 / EAR 05, as the garage
// planner]. Across the width: modules of 16.00 m (stalls – aisle – stalls); a rest ≥ 11.00 m holds a one-sided row.
// A tree slot takes one stall width every `baumAlle` stalls [ASSUMED office rule 1 tree / 5 stalls, local tree by-laws vary].
// Concept test fit for the feasibility stage, no permit layout. Pure, node-testable.

import { TG_STPL_B, TG_STPL_L, stellplatzNachweis } from "@designer/lib/tiefgarage";

/** Aisle width at 90° stalls, m [ASSUMED EAR 05]. */
export const FAHRGASSE_M = 6.0;
/** Default: one tree slot after this many stalls [ASSUMED]. 0 = no trees. */
export const BAUM_ALLE_STANDARD = 5;

/**
 * Above-ground parking test fit.
 * @param {{laenge_m: number, breite_m: number, sperr_m?: number, baumAlle?: number, weAnzahl?: number, kfzSchluessel?: number, tg_stk?: number}} p
 *   lengths in m; sperr_m = total length of blocked strips across the field
 * @returns {{reihen: Array<{seiten: number, stk: number}>, stellplaetze: number, baeume: number, fahrgassen: number,
 *   flaeche_m2: number, nachweis: ReturnType<typeof stellplatzNachweis>, hinweise: Array<{text: string, werte: Record<string, string>}>}}
 *   hinweise: i18n key with {placeholders} and their values (lengths in m, two decimals, decimal comma)
 */
export function oberirdischeStellplaetze({ laenge_m, breite_m, sperr_m = 0, baumAlle = BAUM_ALLE_STANDARD, weAnzahl = 0, kfzSchluessel, tg_stk = 0 }) {
  const L = Math.max(0, Number(laenge_m) || 0), B = Math.max(0, Number(breite_m) || 0);
  const nutzL = Math.max(0, L - Math.max(0, Number(sperr_m) || 0));
  const modul = 2 * TG_STPL_L + FAHRGASSE_M, einseitig = TG_STPL_L + FAHRGASSE_M;
  const de2 = (/** @type {number} */ m) => m.toFixed(2).replace(".", ",");
  /** @type {Array<{text: string, werte: Record<string, string>}>} */
  const hinweise = [];
  const reihen = [];
  const voll = Math.floor(B / modul + 1e-9);
  for (let i = 0; i < voll; i++) reihen.push({ seiten: /** @type {1|2} */ (2) });
  const rest = B - voll * modul;
  if (rest >= einseitig - 1e-9) reihen.push({ seiten: 1 });
  else if (rest > 0.5) hinweise.push({ text: "{m} m Breite bleiben ungenutzt", werte: { m: de2(rest) } });
  // stalls per side of one row: slots of 2.50 m, every (baumAlle + 1)-th slot is a tree
  const plaetze = Math.floor(nutzL / TG_STPL_B + 1e-9);
  const n = Math.max(0, Math.round(Number(baumAlle) || 0));
  const baeumeJeSeite = n > 0 ? Math.floor(plaetze / (n + 1)) : 0;
  const stkJeSeite = plaetze - baeumeJeSeite;
  const out = reihen.map((r) => ({ seiten: r.seiten, stk: stkJeSeite * r.seiten }));
  const stellplaetze = out.reduce((s, r) => s + r.stk, 0);
  const baeume = baeumeJeSeite * reihen.reduce((s, r) => s + r.seiten, 0);
  if (!reihen.length && B > 0) hinweise.push({ text: "Feld schmaler als {m} m — keine Reihe möglich", werte: { m: de2(einseitig) } });
  return {
    reihen: out, stellplaetze, baeume, fahrgassen: reihen.length, flaeche_m2: Math.round(L * B),
    nachweis: stellplatzNachweis({ weAnzahl, kfzSchluessel, tg_stk, oberirdisch_stk: stellplaetze }), hinweise,
  };
}
