// baupreisindex-daten.js — the official construction price index series the office catalogue "Preisindexreihe" ships with (plan
// 23.12.2026, part A). Data only; the arithmetic (forecast points, choice of the series) is in src/lib/baupreisindex.js.
//
// Actual values: Statistisches Bundesamt (Destatis), price indices for buildings, table bpr110, new construction (conventional
// building), including VAT, original values 2021 = 100, reporting months February / May / August / November, 02/2021 to 08/2026.
// Retrieved 23.12.2026, licence "Datenlizenz Deutschland – Namensnennung – Version 2.0" (the source must be named).
// The page says it is no longer updated since week 43/2026: newer values (11/2026: January 2027) come from GENESIS-Online and are
// entered by hand in the catalogue editor (AVA → Mengenregeln → Kataloge → Preisindexreihe).
//
// Forecast: only annual rates per scenario are stored, never forecast points (they are calculated from the last actual value).
//   niedrig = BBSR forecast (Kiel Economics for the BBSR, article of 16.09.2026, state July 2026): 2027 +2,7 %, 2028 +2,5 %;
//             the rate from 2029 on is [ASSUMED] (the 2028 rate carried on).
//   mittel  = [ASSUMED] mean of the last four annual rates of residential buildings: (3,2 + 3,3 + 5,0 + 5,5) / 4 = 4,25 → 4,3 %.
//   hoch    = [ASSUMED] the last annual rate of residential buildings (08/2026: +5,5 %) carried on.
//
// In:  nothing. Out: BAUPREISINDEX_REIHEN (three catalogue rows), ALTE_ANNAHME_REIHE / ALTE_ANNAHME_PUNKTE (the assumed series
//      shipped before, to recognise it in existing installations). Index values: dimensionless, 2021 = 100; rates: fractions.

/** [period YYYY-MM, residential, office, commercial buildings], index 2021 = 100. */
const WERTE = /** @type {ReadonlyArray<[string, number, number, number]>} */ ([
  ['2021-02', 95.0, 94.7, 94.8],
  ['2021-05', 98.7, 98.5, 98.5],
  ['2021-08', 102.1, 102.2, 102.2],
  ['2021-11', 104.2, 104.6, 104.5],
  ['2022-02', 108.8, 109.4, 109.1],
  ['2022-05', 115.9, 116.7, 117.0],
  ['2022-08', 118.9, 119.9, 120.0],
  ['2022-11', 121.7, 122.8, 122.8],
  ['2023-02', 125.0, 126.0, 125.9],
  ['2023-05', 126.0, 127.1, 126.8],
  ['2023-08', 126.4, 127.6, 127.3],
  ['2023-11', 126.9, 128.2, 127.8],
  ['2024-02', 128.5, 130.0, 129.5],
  ['2024-05', 129.4, 131.0, 130.3],
  ['2024-08', 130.3, 132.0, 131.2],
  ['2024-11', 130.8, 132.6, 131.8],
  ['2025-02', 132.6, 134.5, 133.6],
  ['2025-05', 133.6, 135.6, 134.7],
  ['2025-08', 134.3, 136.4, 135.5],
  ['2025-11', 135.0, 137.3, 136.1],
  ['2026-02', 137.0, 139.4, 138.1],
  ['2026-05', 140.3, 142.7, 141.4],
  ['2026-08', 141.7, 144.2, 142.9],
]);

/** Common origin of the three rows. */
const HERKUNFT = Object.freeze({
  scope: 'buero', projekt_override_id: null,
  basis: '2021=100', einschl_ust: true, assumed: false,
  quelle: 'Statistisches Bundesamt (Destatis), Preisindizes für Bauwerke, Tabelle bpr110, Neubau in konventioneller Bauart, einschließlich Umsatzsteuer',
  url: 'https://www.destatis.de/DE/Themen/Wirtschaft/Konjunkturindikatoren/Preise/bpr110.html',
  abruf: '2026-12-23',
  lizenz: 'Datenlizenz Deutschland – Namensnennung – Version 2.0',
  hinweis: 'Seite seit KW 43/2026 nicht mehr aktualisiert; neue Werte aus GENESIS-Online von Hand eintragen',
});

const BBSR = 'BBSR, Prognosestand Juli 2026 (Fachbeitrag 16.09.2026), Bauleistungen insgesamt';

/**
 * The three scenarios. For office and commercial buildings the rates are the same; that they fit there too is an assumption and
 * says so in the origin.
 * @param {boolean} wohnen residential series
 */
const szenarien = (wohnen) => {
  const zusatz = wohnen ? '' : '; Übertragung auf diese Gebäudeart angenommen';
  return [
    { key: 'niedrig', name: 'niedrig', raten: [
      { ab_jahr: 2027, satz: 0.027, assumed: !wohnen, herkunft: `${wohnen ? '' : '[ASSUMED] '}${BBSR}${zusatz}` },
      { ab_jahr: 2028, satz: 0.025, assumed: !wohnen, herkunft: `${wohnen ? '' : '[ASSUMED] '}${BBSR}${zusatz}` },
      { ab_jahr: 2029, satz: 0.025, assumed: true, herkunft: `[ASSUMED] Satz 2028 fortgeschrieben${zusatz}` },
    ] },
    { key: 'mittel', name: 'mittel', raten: [
      { ab_jahr: 2027, satz: 0.043, assumed: true, herkunft: `[ASSUMED] Mittel der letzten vier Jahresraten Wohngebäude (3,2 / 3,3 / 5,0 / 5,5 %)${zusatz}` },
    ] },
    { key: 'hoch', name: 'hoch', raten: [
      { ab_jahr: 2027, satz: 0.055, assumed: true, herkunft: `[ASSUMED] Jahresrate 08/2026 Wohngebäude (+5,5 %) fortgeschrieben${zusatz}` },
    ] },
  ];
};

/** @param {1|2|3} spalte column of WERTE */
const punkte = (spalte) => WERTE.map((z) => ({ periode: z[0], wert: z[spalte], prognose: false }));

/**
 * 11/2020 is not on the page; the page gives +4,5 % to the previous quarter for 02/2021 → 95,0 / 1,045 = 90,9. Needed by cost
 * estimates of November 2020 (index layers "2020-11" in the cost calculation). It contains 16 % VAT (temporary rate, second half of
 * 2020), all later points 19 %: a factor from 11/2020 overstates net prices by up to 1,19 / 1,16 − 1 = 2,6 %.
 */
const PUNKT_2020_11 = Object.freeze({ periode: '2020-11', wert: 90.9, prognose: false, abgeleitet: true,
  herkunft: 'abgeleitet aus +4,5 % zum Vorquartal (95,0 / 1,045); enthält 16 % USt, spätere Punkte 19 %' });

/** The office rows of the catalogue "Preisindexreihe", one per building kind (index_art). */
export const BAUPREISINDEX_REIHEN = Object.freeze([
  { ...HERKUNFT, reihe: 'Baupreisindex Wohngebäude, Neubau (Destatis)', index_art: 'wohngebaeude',
    punkte: [{ ...PUNKT_2020_11 }, ...punkte(1)], szenarien: szenarien(true) },
  { ...HERKUNFT, reihe: 'Baupreisindex Bürogebäude, Neubau (Destatis)', index_art: 'buerogebaeude',
    punkte: punkte(2), szenarien: szenarien(false) },
  { ...HERKUNFT, reihe: 'Baupreisindex gewerbliche Betriebsgebäude, Neubau (Destatis)', index_art: 'gewerbe',
    punkte: punkte(3), szenarien: szenarien(false) },
]);

/** Name of the assumed series shipped until 12/2026. */
export const ALTE_ANNAHME_REIHE = 'destatis Baupreisindex Wohngebäude (Neubau)';

/** Its nine points, never checked against the source: only to recognise the row (and as fixed test data of the parity gates). */
export const ALTE_ANNAHME_PUNKTE = Object.freeze([
  { periode: '2020-11', wert: 95.0, prognose: false },
  { periode: '2021-11', wert: 100.0, prognose: false },
  { periode: '2022-11', wert: 116.0, prognose: false },
  { periode: '2023-11', wert: 125.0, prognose: false },
  { periode: '2024-11', wert: 131.0, prognose: false },
  { periode: '2025-11', wert: 137.0, prognose: false },
  { periode: '2026-05', wert: 141.0, prognose: false },
  { periode: '2027-06', wert: 150.0, prognose: true },
  { periode: '2028-06', wert: 157.5, prognose: true },
]);
