// Plan 2030 A1 — life-cycle costs (LCC) of a building variant: construction costs plus the present value of the
// running costs after DIN 18960 (Nutzungskosten im Hochbau) over a period of 30 or 50 years.
//
// In:  areas of a variant (BGF, outer wall, roof, living area in m²), construction cost per m² BGF (€), period (years),
//      interest and price escalation (% p. a.).
// Out: construction costs, running costs per year by DIN 18960 cost group, present value, LCC per m² living area (€).
//
// DIN 18960 groups used: KG 300 Betriebskosten (310 supply: heating energy; 330 cleaning; 350 operation/inspection) and
// KG 400 Instandsetzungskosten (replacement of components after their service life). KG 100 Kapitalkosten and 200
// Objektmanagement are left out: they do not differ between design variants [ASSUMED].
// Cost and lifetime values are [ASSUMED] orders of magnitude (BKI/BNB Nutzungsdauertabelle as the way to proven values,
// licence open — plan § 6). Planning figure, no LCC verification after BNB. Pure, node-testable.

/** Default construction cost KG 300+400 per m² BGF, € net [ASSUMED residential mid standard]. */
export const HERSTELLKOSTEN_STANDARD_EUR_M2 = 2600;

/**
 * Running costs per year [ASSUMED]:
 *   heizung_kwh_m2_wf  heating demand per m² living area, kWh/m²a, plus loss per m² envelope (A/V effect);
 *   energiepreis       € per kWh; reinigung € per m² BGF and year; betrieb € per m² BGF and year (inspection, maintenance).
 */
export const BETRIEB = Object.freeze({
  heizung_kwh_m2_wf: 25, huelle_kwh_m2: 12, energiepreis_eur_kwh: 0.12, reinigung_eur_m2: 4, betrieb_eur_m2: 6,
});

/**
 * Replacement after service life (DIN 18960 KG 400) [ASSUMED after the BNB service-life table]: component, share of the
 * construction cost, service life in years.
 */
export const ERSATZ = Object.freeze([
  { key: "tga", label: "Technische Anlagen", anteil: 0.22, nutzungsdauer: 25 },
  { key: "fenster", label: "Fenster und Türen", anteil: 0.08, nutzungsdauer: 35 },
  { key: "dach", label: "Dachabdichtung / -deckung", anteil: 0.05, nutzungsdauer: 30 },
  { key: "ausbau", label: "Bodenbeläge, Anstriche", anteil: 0.07, nutzungsdauer: 20 },
  { key: "fassade", label: "Fassadenoberfläche", anteil: 0.04, nutzungsdauer: 40 },
]);

/** Periods offered, years. */
export const BETRACHTUNGSZEITRAEUME = Object.freeze([30, 50]);

/**
 * Present value factor of a cost that grows with `steigerung` and is discounted with `zins` (both fractions), paid at the
 * end of year `jahr`.
 * @param {number} jahr @param {number} zins @param {number} steigerung
 */
export function barwertFaktor(jahr, zins, steigerung) {
  return Math.pow((1 + steigerung) / (1 + zins), jahr);
}

/**
 * Life-cycle costs of one variant.
 * @param {{bgf_m2: number|null, wohnflaeche_m2: number|null, huelle_m2?: number|null, herstellkosten_eur_m2?: number,
 *   jahre?: number, zins_pct?: number, steigerung_pct?: number}} v areas in m², costs € net, rates in % p. a.
 * @returns {null|{herstellung: number, betrieb_jahr: number, kg300_jahr: {310: number, 330: number, 350: number},
 *   barwert_betrieb: number, barwert_ersatz: number, lcc: number, lcc_je_m2_wf: number, jahre: number}} € (rounded)
 */
export function lebenszykluskosten({ bgf_m2, wohnflaeche_m2, huelle_m2 = 0, herstellkosten_eur_m2 = HERSTELLKOSTEN_STANDARD_EUR_M2,
  jahre = 50, zins_pct = 2.5, steigerung_pct = 2 }) {
  const bgf = Number(bgf_m2), wf = Number(wohnflaeche_m2), hu = Math.max(0, Number(huelle_m2) || 0);
  if (!(bgf > 0) || !(wf > 0)) return null;
  const n = Math.max(1, Math.round(Number(jahre) || 50));
  const i = (Number(zins_pct) || 0) / 100, g = (Number(steigerung_pct) || 0) / 100;
  const herstellung = bgf * (Number(herstellkosten_eur_m2) > 0 ? Number(herstellkosten_eur_m2) : HERSTELLKOSTEN_STANDARD_EUR_M2);
  const kg310 = (wf * BETRIEB.heizung_kwh_m2_wf + hu * BETRIEB.huelle_kwh_m2) * BETRIEB.energiepreis_eur_kwh;
  const kg330 = bgf * BETRIEB.reinigung_eur_m2;
  const kg350 = bgf * BETRIEB.betrieb_eur_m2;
  const jahr = kg310 + kg330 + kg350;
  let rbf = 0;
  for (let t = 1; t <= n; t++) rbf += barwertFaktor(t, i, g);
  let ersatz = 0;
  for (const e of ERSATZ) for (let t = e.nutzungsdauer; t < n; t += e.nutzungsdauer) ersatz += herstellung * e.anteil * barwertFaktor(t, i, g);
  const r = Math.round;
  const lcc = herstellung + jahr * rbf + ersatz;
  return { herstellung: r(herstellung), betrieb_jahr: r(jahr), kg300_jahr: { 310: r(kg310), 330: r(kg330), 350: r(kg350) },
    barwert_betrieb: r(jahr * rbf), barwert_ersatz: r(ersatz), lcc: r(lcc), lcc_je_m2_wf: r(lcc / wf), jahre: n };
}
