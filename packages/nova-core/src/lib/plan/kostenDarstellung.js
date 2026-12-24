// kostenDarstellung.js — the ONE place for how an amount of money looks on an element of the model (cost lens of the 3D view,
// user 23.12.2026): three colour scales to switch between, the class limits in euros for the legend, and the colour of one element.
// Counterpart of statusDarstellung.js (status → colour); the lens that uses it stores nothing in the model.
//
// Scales (decision of the user, 23.12.2026: "alles togglebar"; default "ampel" after wish W-1223-06 "grün ist es, wenn's günstig ist …
// dann wird's rot" [ASSUMED default, the user has not confirmed it — one constant, STANDARD_KOSTEN_SKALA]):
//   gruen        one hue, light = cheap → dark = expensive, five classes. Readable without colour vision (lightness alone).
//   ampel        green → yellow → red, five classes. NOT safe for red-green colour blindness by hue; the amount pattern on
//                the surface and the legend carry the amount as text, so colour is never the only carrier. Red and yellow
//                also mean Neubau and Abbruch in the status lenses — the legend of the cost lens says what they mean here.
//   kostengruppe one colour per cost group DIN 276 (second level); the amount is only in the pattern and the legend.
// The hex values are checked with the palette validator of the data-viz method (OKLab ΔE under simulated protan/deutan, lightness
// steps, contrast): gruen passes as an ordinal ramp; ampel passes neighbour separation, its yellow is lighter than a chart mark on a
// white sheet should be (accepted: a mesh in a lit 3D scene, with a text tag); kostengruppe is the method's eight validated hues in
// their fixed order — in a 3D model any two can touch, where only three hues are safe, so the tag and the inspector name the group.
//
// Classes: limits on the 1-2-5 series below the largest amount (… 1 000, 2 000, 5 000, 10 000 …). Amounts per element are skewed (one
// outer wall against twenty windows); equal steps would put almost everything into the lowest class, and round limits read as euros.
//
// In:  amounts in euros, cost groups as three digits. Out: KOSTEN_SKALEN, KOSTEN_OHNE, kostenGrenzen(), kostenStufe(), stufenFarben(),
//      kostenGruppe(), kostenFarbe(), kostenLegende(), KOSTEN_BRILLE, KOSTEN_ZAHLEN, kostenText(), kostenTeile(). No I/O.

/** @typedef {'gruen'|'ampel'|'kostengruppe'} KostenSkalaId */

/** Look of an element that carries no amount: neutral grey, faded (opacity 0…1), so the priced elements stand out. */
export const KOSTEN_OHNE = Object.freeze({ label: 'ohne Kosten', hex: '#c8d0db', deckkraft: 0.35 });

/** Default scale. */
export const STANDARD_KOSTEN_SKALA = 'ampel';

/**
 * The scales. `stufen`: five colours, cheap → expensive. `gruppen`: colour and label per second-level cost group, in legend order;
 * "sonst" = any other group. Labels and purposes are German UI strings (i18n keys).
 * @type {Readonly<Record<KostenSkalaId, Readonly<{id: KostenSkalaId, label: string, zweck: string, stufen?: readonly string[],
 *   gruppen?: Readonly<Record<string, Readonly<{label: string, hex: string}>>>}>>>}
 */
export const KOSTEN_SKALEN = Object.freeze({
  gruen: Object.freeze({ id: 'gruen', label: 'Grün', zweck: 'Hell ist günstig, dunkel ist teuer',
    stufen: Object.freeze(['#80c47d', '#58a95f', '#378c4a', '#1e6e35', '#0c4c21']) }),
  ampel: Object.freeze({ id: 'ampel', label: 'Ampel', zweck: 'Grün ist günstig, Rot ist teuer',
    stufen: Object.freeze(['#116d33', '#63ad3b', '#e9c11c', '#e36a16', '#a81b1b']) }),
  kostengruppe: Object.freeze({ id: 'kostengruppe', label: 'Kostengruppe', zweck: 'Eine Farbe je Kostengruppe nach DIN 276',
    gruppen: Object.freeze({
      '310': Object.freeze({ label: 'Baugrube / Erdbau', hex: '#257de0' }),
      '320': Object.freeze({ label: 'Gründung, Unterbau', hex: '#f47230' }),
      '330': Object.freeze({ label: 'Außenwände', hex: '#00b894' }),
      '340': Object.freeze({ label: 'Innenwände', hex: '#f2a600' }),
      '350': Object.freeze({ label: 'Decken', hex: '#ee7fac' }),
      '360': Object.freeze({ label: 'Dächer', hex: '#008a17' }),
      '390': Object.freeze({ label: 'Sonstige Baukonstruktionen', hex: '#6a4ce2' }),
      '400': Object.freeze({ label: 'Technische Anlagen', hex: '#ec4647' }),
      sonst: Object.freeze({ label: 'Andere Kostengruppen', hex: '#7b8794' }),
    }) }),
});

/**
 * Scale by id; unknown ids fall back to the default (never an uncoloured model).
 * @param {string|null|undefined} id
 */
export function kostenSkala(id) {
  return KOSTEN_SKALEN[/** @type {KostenSkalaId} */ (id)] || KOSTEN_SKALEN[STANDARD_KOSTEN_SKALA];
}

/**
 * Largest value of the 1-2-5 series strictly below x (x > 0): 23 800 → 20 000, 20 000 → 10 000, 1 → 0,5.
 * @param {number} x @returns {number}
 */
function eins25Unter(x) {
  const e = Math.floor(Math.log10(x));
  for (const [m, d] of [[5, 0], [2, 0], [1, 0], [5, -1]]) {
    const v = m * 10 ** (e + d);
    if (v < x) return v;
  }
  return 10 ** (e - 1);
}

/**
 * Class limits for a set of amounts: up to four limits of the 1-2-5 series, ascending, the highest just below the largest amount.
 * Limits at or below the smallest amount are left out (they would only make empty classes); equal amounts give no limit, one class.
 * @param {number[]} betraege amounts in euros; values ≤ 0 or not finite are ignored
 * @param {number} [stufen] number of classes at most, default 5
 * @returns {number[]} limits in euros; an amount belongs to the class above a limit when it is ≥ that limit
 */
export function kostenGrenzen(betraege, stufen = 5) {
  const werte = (Array.isArray(betraege) ? betraege : []).filter((v) => Number.isFinite(v) && v > 0);
  if (!werte.length) return [];
  const max = Math.max(...werte), min = Math.min(...werte);
  /** @type {number[]} */
  const grenzen = [];
  for (let g = eins25Unter(max); grenzen.length < stufen - 1 && g > min; g = eins25Unter(g)) grenzen.unshift(g);
  return grenzen;
}

/**
 * Class of an amount: 0 = cheapest … grenzen.length = most expensive.
 * @param {number} betrag euros @param {number[]} grenzen ascending limits (kostenGrenzen)
 * @returns {number}
 */
export function kostenStufe(betrag, grenzen) {
  let i = 0;
  while (i < grenzen.length && betrag >= grenzen[i]) i += 1;
  return i;
}

/**
 * The colours of n classes, taken evenly from a scale's five: 5 → all, 3 → first, middle, last, 1 → the middle one.
 * @param {string|null|undefined} skalaId @param {number} n number of classes, 1…5
 * @returns {string[]} hex colours, cheap → expensive; empty for a scale without classes (kostengruppe)
 */
export function stufenFarben(skalaId, n) {
  const stufen = kostenSkala(skalaId).stufen;
  if (!stufen) return [];
  const k = Math.max(1, Math.min(stufen.length, Math.round(n) || 1));
  if (k === 1) return [stufen[Math.floor(stufen.length / 2)]];
  return Array.from({ length: k }, (_, i) => stufen[Math.round((i * (stufen.length - 1)) / (k - 1))]);
}

/**
 * Second-level cost group a three-digit cost group is shown under: "331" → "330", every KG 400 → "400", others → "sonst".
 * @param {string|null|undefined} kg @returns {string} key of KOSTEN_SKALEN.kostengruppe.gruppen
 */
export function kostenGruppe(kg) {
  const s = String(kg ?? '');
  if (!/^\d{3}$/.test(s)) return 'sonst';
  const g = s[0] === '4' ? '400' : `${s.slice(0, 2)}0`;
  return g in /** @type {Record<string, unknown>} */ (KOSTEN_SKALEN.kostengruppe.gruppen) ? g : 'sonst';
}

/**
 * Colour of one element under the cost lens.
 * @param {string|null|undefined} skalaId
 * @param {{betrag?: number|null, kg?: string|null}|null|undefined} eintrag amount of the element in euros and the cost group of its largest share
 * @param {number[]} grenzen class limits of all amounts shown (kostenGrenzen)
 * @returns {{farbe: string, deckkraft: number, stufe: number|null, gruppe: string|null}} farbe "#rrggbb", deckkraft 0…1;
 *   an element without an amount gets the grey of KOSTEN_OHNE (stufe and gruppe null)
 */
export function kostenFarbe(skalaId, eintrag, grenzen) {
  const betrag = Number(eintrag?.betrag);
  if (!eintrag || !Number.isFinite(betrag) || betrag <= 0) return { farbe: KOSTEN_OHNE.hex, deckkraft: KOSTEN_OHNE.deckkraft, stufe: null, gruppe: null };
  const skala = kostenSkala(skalaId);
  if (skala.gruppen) {
    const gruppe = kostenGruppe(eintrag.kg);
    return { farbe: skala.gruppen[gruppe].hex, deckkraft: 1, stufe: null, gruppe };
  }
  const stufe = kostenStufe(betrag, grenzen);
  return { farbe: stufenFarben(skala.id, grenzen.length + 1)[stufe], deckkraft: 1, stufe, gruppe: null };
}

/**
 * @typedef {object} LegendenZeile one row of the cost lens' legend
 * @property {string} schluessel "stufe-0" …, or the cost group key
 * @property {string} farbe "#rrggbb"
 * @property {number|null} von lower limit in euros (inclusive), null = open
 * @property {number|null} bis upper limit in euros (exclusive), null = open
 * @property {string|null} label German text (i18n key) for cost group rows, null for class rows (the limits are the text)
 * @property {number} anzahl number of elements in the row
 * @property {number} betrag sum of their amounts, euros
 */

/**
 * The legend rows of a scale for the elements shown: per class (cheap → expensive) with its limits, or per cost group that occurs.
 * @param {string|null|undefined} skalaId
 * @param {Array<{betrag?: number|null, kg?: string|null}>} eintraege the elements with an amount
 * @param {number[]} grenzen class limits (kostenGrenzen)
 * @returns {LegendenZeile[]}
 */
export function kostenLegende(skalaId, eintraege, grenzen) {
  const skala = kostenSkala(skalaId);
  const liste = (Array.isArray(eintraege) ? eintraege : []).filter((e) => Number.isFinite(Number(e?.betrag)) && Number(e.betrag) > 0);
  if (skala.gruppen) {
    const gruppen = skala.gruppen;
    return Object.keys(gruppen).map((g) => {
      const drin = liste.filter((e) => kostenGruppe(e.kg) === g);
      return { schluessel: g, farbe: gruppen[g].hex, von: null, bis: null, label: gruppen[g].label, anzahl: drin.length, betrag: drin.reduce((s, e) => s + Number(e.betrag), 0) };
    }).filter((z) => z.anzahl > 0);
  }
  const farben = stufenFarben(skala.id, grenzen.length + 1);
  return farben.map((farbe, i) => {
    const drin = liste.filter((e) => kostenStufe(Number(e.betrag), grenzen) === i);
    return { schluessel: `stufe-${i}`, farbe, von: i === 0 ? null : grenzen[i - 1], bis: i === grenzen.length ? null : grenzen[i], label: null,
      anzahl: drin.length, betrag: drin.reduce((s, e) => s + Number(e.betrag), 0) };
  });
}

/**
 * The cost lens as an entry of the 3D view's lens chooser. It is no status lens (plan/brillen.js BRILLEN decides per renovation
 * status): it is laid over the input lens, so every element stays visible and the amount decides the look. Label and purpose are
 * German UI strings (i18n keys).
 */
export const KOSTEN_BRILLE = Object.freeze({ id: 'kosten', label: 'Kosten', zweck: 'Was jedes Bauteil kostet — Farbe und Betrag auf der Fläche' });

/**
 * How the amount is written on the surface (user 23.12.2026: repeated, readable, fixed on the element; "wie in dem Spielfilm Matrix").
 * leuchtend: dark surface, the digits glow in the scale colour. flaeche: the surface in the scale colour, the digits in a contrast ink.
 * `grund`: share of the scale colour in the dark ground, 0…1; `leuchten`: share of the pattern added as light of its own, 0…1, so
 * the digits stay readable on faces in shadow. [ASSUMED values, tuned by eye against the Musterhaus page.]
 */
export const KOSTEN_ZAHLEN = Object.freeze({
  standard: 'leuchtend',
  stile: Object.freeze({
    leuchtend: Object.freeze({ id: 'leuchtend', label: 'Leuchtend', dunkel: '#05090b', grund: 0.2, leuchten: 0.6 }),
    flaeche: Object.freeze({ id: 'flaeche', label: 'Auf Farbfläche', dunkel: '#0b1220', hell: '#ffffff', leuchten: 0 }),
  }),
});

/**
 * Number and unit of an amount, written apart so the sign can sit close to the digits (user 23.12.2026: "ist das Eurozeichen zu weit
 * weg?"). German notation, whole euros.
 * @param {number|null|undefined} betrag euros (or euros per m²)
 * @param {{jeM2?: boolean}} [opt] jeM2: the amount is per m²
 * @returns {{zahl: string, einheit: string}} zahl "—" without a finite amount
 */
export function kostenTeile(betrag, { jeM2 = false } = {}) {
  const einheit = jeM2 ? '€/m²' : '€';
  if (betrag === null || betrag === undefined || !Number.isFinite(Number(betrag))) return { zahl: '—', einheit };
  return { zahl: Math.round(Number(betrag)).toLocaleString('de-DE'), einheit };
}

/**
 * An amount as text, German notation, whole euros: "23.800 €", per m² "412 €/m²"; "—" without a finite amount.
 * @param {number|null|undefined} betrag euros (or euros per m²)
 * @param {{jeM2?: boolean}} [opt]
 * @returns {string}
 */
export function kostenText(betrag, opt = {}) {
  const { zahl, einheit } = kostenTeile(betrag, opt);
  return zahl === '—' ? zahl : `${zahl}\u00a0${einheit}`;
}
