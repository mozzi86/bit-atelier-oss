// skizzeZuLv.js — the chain sketch → walls → quantities → LV (12.12.2026, plan PLAN-10X stage 1, model video V1): a sketch
// with dimensions (outline points from the 2D-scan skill, or length × width typed in) becomes the hull of the building through
// the same createBuildingModel the BIM studio renders, its walls and slabs become quantities per element (wall area m²,
// concrete m³, masonry m², reinforcement / steel kg), and the quantities become LV positions with quantities and assumed unit
// prices that kostenschaetzungAusLv prices like any other LV.
//
// 22.12.2026: per element a build-up of the component library may replace the building method (aufbau_aussen, aufbau_innen,
// aufbau_decke, aufbau_dach — catalogue references, aufbauLv.js). Elements without one are calculated exactly as before.
//
// In:  {footprintM | laenge+breite, storeys, storeyHeight, bauart, innenwaende_m?, oeffnungsanteil?, aufbau_*?}. With a build-up the
//      catalogue must be loaded first (await ladeKatalog()).
// Out: skizzeNormalisieren(), mengenAusSkizze(), lvAusMengen(), skizzeZuLv(). Pure — no React, no API (script, harness, app).
//
// Every rate below is [ASSUMED] (office rules of thumb, not from a standard or a price database): the result is a first
// estimate the LV replaces with real offers; each assumed value is listed in `annahmen` so the reader sees what was guessed.

import { createBuildingModel } from '@core/lib/buildingModel';
import { kennwertFuer, rohbauPreise, ROHBAU_PREISE } from '@core/lib/bauteil/aufbauKennwerte.js';
import { aufbauLesen, aufbauMengen, BAUTEILE } from './aufbauLv.js';

/** Building methods of the hull: masonry with concrete slabs, all concrete, light steel studs on a concrete slab. */
export const BAUARTEN = Object.freeze(['mauerwerk', 'beton', 'staenderwerk']);

/**
 * Rules of thumb. [ASSUMED] office values 12.12.2026 — replace per project.
 * bewehrung_kg_m3: reinforcement per m³ of concrete (slabs ~ 90–110); staender_kg_m2: light steel framing per m² of wall
 * (V1 showed 1.112 kg on 151,5 m² ≈ 7,3); oeffnungsanteil: share of the outer wall area that is windows and doors;
 * innenwand_faktor: load-bearing inner wall length per storey as a share of the perimeter when none is given.
 */
export const KENNWERTE = Object.freeze({
  bodenplatte_dicke_m: 0.25,
  decke_dicke_m: 0.2,
  wand_dicke_m: 0.24,
  innenwand_dicke_m: 0.175,
  bewehrung_kg_m3: 100,
  staender_kg_m2: 7.3,
  oeffnungsanteil: 0.2,
  innenwand_faktor: 0.4,
});

/** Unit prices, euros net. [ASSUMED] rough market values 2026 for a first estimate, not offers. */
export const EINHEITSPREISE = Object.freeze({
  ...ROHBAU_PREISE,
  mauerwerk_aussen_m2: 95,
  mauerwerk_innen_m2: 75,
  staender_kg: 4.5,
  beplankung_m2: 38,
});

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
/** @param {unknown} v @returns {number|null} */
const zahl = (v) => {
  if (v == null || v === '') return null;
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
  return Number.isFinite(n) ? n : null;
};

/** Shoelace area of an x/z polygon, m². @param {Array<{x: number, z: number}>} p */
export function polygonFlaeche(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i].x * q.z - q.x * p[i].z; }
  return Math.abs(s) / 2;
}

/** Perimeter of an x/z polygon, m. @param {Array<{x: number, z: number}>} p */
export function polygonUmfang(p) {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += Math.hypot(q.x - p[i].x, q.z - p[i].z); }
  return s;
}

/**
 * @typedef {object} Skizze
 * @property {Array<{x: number, z: number}>} footprintM outline in metres
 * @property {number} storeys
 * @property {number} storeyHeight m
 * @property {'mauerwerk'|'beton'|'staenderwerk'} bauart
 * @property {number|null} innenwaende_m load-bearing inner wall length per storey, m (null = assumed from the perimeter)
 * @property {number} oeffnungsanteil
 * @property {Partial<Record<import('./aufbauLv.js').BauteilArt, import('./aufbauLv.js').LvAufbau>>} aufbauten library build-ups per element (empty = building method)
 */

/**
 * Reads the input of the chain into a sketch, or throws an Error in plain text. Accepts an outline (`footprintM` [{x,z}] or
 * `punkte` [[x,z]] as the 2D-scan skill writes them) or `laenge` × `breite`; numbers may be strings with a decimal comma.
 * @param {any} e
 * @returns {Skizze}
 */
export function skizzeNormalisieren(e) {
  if (!e || typeof e !== 'object') throw new Error('Eingabe fehlt: Umriss (footprintM/punkte) oder Länge und Breite angeben');
  /** @type {Array<{x: number, z: number}>|null} */
  let fp = null;
  const roh = Array.isArray(e.footprintM) ? e.footprintM : Array.isArray(e.punkte) ? e.punkte : null;
  if (roh) {
    fp = roh.map((/** @type {any} */ p) => (Array.isArray(p) ? { x: zahl(p[0]), z: zahl(p[1]) } : { x: zahl(p?.x), z: zahl(p?.z ?? p?.y) }))
      .filter((p) => p.x !== null && p.z !== null).map((p) => ({ x: /** @type {number} */ (p.x), z: /** @type {number} */ (p.z) }));
    if (fp.length < 3) throw new Error('Umriss braucht mindestens 3 Punkte mit Zahlen');
  } else {
    const l = zahl(e.laenge); const b = zahl(e.breite);
    if (!(l && l > 0 && b && b > 0)) throw new Error('Länge und Breite in Metern angeben (größer 0)');
    fp = [{ x: 0, z: 0 }, { x: l, z: 0 }, { x: l, z: b }, { x: 0, z: b }];
  }
  if (polygonFlaeche(fp) <= 0) throw new Error('Umriss hat keine Fläche');
  const storeys = Math.max(1, Math.round(zahl(e.storeys ?? e.geschosse) ?? 1));
  const storeyHeight = zahl(e.storeyHeight ?? e.geschosshoehe) ?? 2.75;
  if (storeyHeight <= 0 || storeyHeight > 10) throw new Error('Geschosshöhe zwischen 0 und 10 m angeben');
  const bauart = BAUARTEN.includes(e.bauart) ? e.bauart : 'mauerwerk';
  const iw = zahl(e.innenwaende_m);
  const oa = zahl(e.oeffnungsanteil);
  /** @type {Skizze['aufbauten']} */
  const aufbauten = {};
  for (const art of /** @type {import('./aufbauLv.js').BauteilArt[]} */ (Object.keys(BAUTEILE))) {
    const ref = e[`aufbau_${art}`];
    if (ref != null && String(ref).trim()) aufbauten[art] = aufbauLesen(String(ref).trim(), art);
  }
  return {
    footprintM: fp, storeys, storeyHeight, bauart,
    innenwaende_m: iw !== null && iw >= 0 ? iw : null,
    oeffnungsanteil: oa !== null && oa >= 0 && oa < 1 ? oa : KENNWERTE.oeffnungsanteil,
    aufbauten,
  };
}

/**
 * @typedef {object} SkizzenMengen
 * @property {number} grundflaeche_m2
 * @property {number} umfang_m
 * @property {number} wandflaeche_aussen_brutto_m2 outer walls, length × height over all storeys
 * @property {number} wandflaeche_aussen_netto_m2 minus the opening share
 * @property {number} wandflaeche_innen_m2 load-bearing inner walls
 * @property {number} wandflaeche_m2 outer net + inner
 * @property {number} beton_m3 base slab + slabs (+ walls when bauart = beton)
 * @property {number} beton_bodenplatte_m3
 * @property {number} beton_decken_m3
 * @property {number} beton_waende_m3 0 unless bauart = beton
 * @property {number} schalung_m2 slab soffits (+ both wall faces when bauart = beton)
 * @property {number} mauerwerk_m2 walls of bauart = mauerwerk plus the masonry cores of library build-ups
 * @property {number} bewehrung_kg
 * @property {number} stahl_staender_kg light steel framing when bauart = staenderwerk, else 0
 * @property {number} staender_flaeche_m2 wall area carried by that framing
 * @property {{wand_anzahl: number, decken_anzahl: number}} modell what createBuildingModel produced
 * @property {string[]} annahmen assumed values, in plain text
 * @property {Array<Record<string, any>>} aufbau_positionen LV positions of the library build-ups, layer by layer
 */

/**
 * Quantities per element of a sketch, read from the walls and slabs of createBuildingModel (the BIM studio's hull).
 * @param {Skizze} s
 * @param {Partial<typeof KENNWERTE>} [kw] own rules of thumb over KENNWERTE
 * @param {{schichtpreise?: Record<string, {m2: number, m3: number, gewerk: string}>, buerowerte?: any[]}} [opt] own layer rates over SCHICHTPREISE
 *   (aufbauLv.js); buerowerte: AufbauKennwert records, the office's rates per type
 * @returns {SkizzenMengen}
 */
export function mengenAusSkizze(s, kw = {}, opt = {}) {
  const k = { ...KENNWERTE, ...kw };
  const modell = createBuildingModel({ footprintM: s.footprintM, storeys: s.storeys, storeyHeight: s.storeyHeight, wallThickness: k.wand_dicke_m, parapet: { enabled: false, height: 0 } });
  const grund = polygonFlaeche(s.footprintM);
  const umfang = polygonUmfang(s.footprintM);
  const annahmen = [
    `Öffnungsanteil Außenwand ${Math.round(s.oeffnungsanteil * 100)} %`,
    `Bodenplatte ${k.bodenplatte_dicke_m} m, Decken ${k.decke_dicke_m} m`,
    `Bewehrung ${k.bewehrung_kg_m3} kg/m³ Beton`,
  ];
  const aussenBrutto = modell.walls.filter((/** @type {any} */ w) => !w.unterirdisch)
    .reduce((/** @type {number} */ a, /** @type {any} */ w) => a + Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) * w.height, 0);
  const aussenNetto = aussenBrutto * (1 - s.oeffnungsanteil);
  let iwLaenge = s.innenwaende_m;
  if (iwLaenge === null) { iwLaenge = umfang * k.innenwand_faktor; annahmen.push(`tragende Innenwände ${Math.round(k.innenwand_faktor * 100)} % des Umfangs je Geschoss`); }
  // the height of all storeys from the model (107-02: one place multiplies storeys by height, @core/lib/bauteil/hoehen.js)
  const innen = iwLaenge * modell.totalHeight;
  // level −1 is the base slab (counted from the outline below); the others are the storey slabs incl. the roof slab
  const deckenFlaeche = modell.slabs.filter((/** @type {any} */ d) => d.level >= 0).reduce((/** @type {number} */ a, /** @type {any} */ d) => a + polygonFlaeche(d.polygon), 0);
  const betonPlatte = grund * k.bodenplatte_dicke_m;
  // areas per element; the topmost slab is the roof
  const oben = Math.max(...modell.slabs.map((/** @type {any} */ d) => d.level));
  const dachFlaeche = modell.slabs.filter((/** @type {any} */ d) => d.level === oben && d.level >= 0).reduce((/** @type {number} */ a, /** @type {any} */ d) => a + polygonFlaeche(d.polygon), 0);
  const flaechen = { aussen: aussenNetto, innen, decke: deckenFlaeche - dachFlaeche, dach: dachFlaeche };
  /** @type {Array<Record<string, any>>} */
  const aufbauPositionen = [];
  /** @type {string[]} */
  const ohnePreis = [];
  let unbewehrt = 0;
  let mehrBewehrung = 0; // kg against the general rate, from office rates
  let angenommen = false;
  let mauerwerk = 0;
  /** Concrete m³ of a library build-up; undefined when the element has none. @param {import('./aufbauLv.js').BauteilArt} art */
  const ausAufbau = (art) => {
    const a = s.aufbauten?.[art];
    if (!a) return undefined;
    const eigen = kennwertFuer(opt.buerowerte, a.ref);
    const r = aufbauMengen(a, art, flaechen[art], { schichtpreise: opt.schichtpreise, ep_m2: eigen?.ep_m2 });
    if (r.positionen.length && eigen?.ep_m2 === undefined) angenommen = true;
    aufbauPositionen.push(...r.positionen);
    for (const n of r.ohnePreis) if (!ohnePreis.includes(n)) ohnePreis.push(n);
    mauerwerk += r.mauerwerk_m2;
    unbewehrt += r.beton_m3 - r.bewehrt_m3;
    if (eigen?.bewehrung_kg_m3 !== undefined) mehrBewehrung += r.bewehrt_m3 * (eigen.bewehrung_kg_m3 - k.bewehrung_kg_m3);
    const werte = [
      ...(eigen?.ep_m2 !== undefined && r.positionen.length ? [`${eigen.ep_m2.toLocaleString('de-DE')} €/m²`] : []),
      ...(eigen?.bewehrung_kg_m3 !== undefined && r.bewehrt_m3 > 0 ? [`${eigen.bewehrung_kg_m3.toLocaleString('de-DE')} kg/m³`] : []),
    ];
    annahmen.push(`${BAUTEILE[art].name}: Aufbau ${a.name}${werte.length ? ` (Bürowert ${werte.join(', ')})` : ''}`);
    return r.beton_m3;
  };
  let betonWaende = 0;
  let schalung = 0;
  let staender = 0;
  let staenderFlaeche = 0;
  for (const [art, flaeche, dicke] of /** @type {Array<['aussen'|'innen', number, number]>} */ ([['aussen', aussenNetto, k.wand_dicke_m], ['innen', innen, k.innenwand_dicke_m]])) {
    const b = ausAufbau(art);
    if (b !== undefined) {
      betonWaende += b;
      if (b > 0) schalung += 2 * flaeche;
    } else if (s.bauart === 'beton') {
      betonWaende += flaeche * dicke;
      schalung += 2 * flaeche;
    } else if (s.bauart === 'mauerwerk') mauerwerk += flaeche;
    else staenderFlaeche += flaeche;
  }
  if (s.bauart === 'staenderwerk' && staenderFlaeche > 0) {
    staender = staenderFlaeche * k.staender_kg_m2;
    annahmen.push(`Stahl-Ständerwerk ${k.staender_kg_m2} kg/m² Wand`);
  }
  let betonDecken = 0;
  for (const art of /** @type {Array<'decke'|'dach'>} */ (['decke', 'dach'])) {
    if (!(flaechen[art] > 0)) continue;
    const b = ausAufbau(art);
    betonDecken += b ?? flaechen[art] * k.decke_dicke_m;
    if (b === undefined || b > 0) schalung += flaechen[art];
  }
  if (angenommen) annahmen.push('Schichtpreise je Materialklasse');
  if (ohnePreis.length) annahmen.push(`ohne Preis: ${ohnePreis.join(', ')}`);
  const beton = betonPlatte + betonDecken + betonWaende;
  return {
    grundflaeche_m2: r2(grund), umfang_m: r2(umfang),
    wandflaeche_aussen_brutto_m2: r2(aussenBrutto), wandflaeche_aussen_netto_m2: r2(aussenNetto),
    wandflaeche_innen_m2: r2(innen), wandflaeche_m2: r2(aussenNetto + innen),
    beton_m3: r2(beton), beton_bodenplatte_m3: r2(betonPlatte), beton_decken_m3: r2(betonDecken), beton_waende_m3: r2(betonWaende),
    schalung_m2: r2(schalung), mauerwerk_m2: r2(mauerwerk),
    bewehrung_kg: r2((beton - unbewehrt) * k.bewehrung_kg_m3 + mehrBewehrung), stahl_staender_kg: r2(staender), staender_flaeche_m2: r2(staenderFlaeche),
    modell: { wand_anzahl: modell.walls.length, decken_anzahl: modell.slabs.filter((/** @type {any} */ d) => d.level >= 0).length },
    annahmen, aufbau_positionen: aufbauPositionen,
  };
}

/**
 * LV positions with quantities from the quantities of a sketch (fields as LVPosition: oz, trade, title, short_text, unit,
 * quantity, unit_price, din276, ust_satz, mengen_modus). Positions with quantity 0 are left out.
 * @param {SkizzenMengen} m
 * @param {Skizze} s
 * @param {Partial<typeof EINHEITSPREISE>} [ep] own unit prices over EINHEITSPREISE
 * @param {Partial<Record<keyof typeof ROHBAU_PREISE, number>>} [buero] office prices (between the two), marked as such at the position
 * @returns {Array<Record<string, any>>}
 */
export function lvAusMengen(m, s, ep = {}, buero = {}) {
  const p = { ...EINHEITSPREISE, ...buero, ...ep };
  const ausBuero = (/** @type {keyof typeof ROHBAU_PREISE} */ k) => buero[k] !== undefined && ep[k] === undefined;
  const [bBeton, bSchalung, bStahl] = [ausBuero('beton_m3'), ausBuero('schalung_m2'), ausBuero('bewehrung_kg')];
  /** @type {Array<[string, string, string, number, number, string, boolean?]>} oz, title, unit, quantity, unit price, din276, office price */
  const zeilen = [
    ['01.01', 'Stahlbeton Bodenplatte C25/30', 'm³', m.beton_bodenplatte_m3, p.beton_m3, '322', bBeton],
    ['01.02', 'Stahlbeton Decken C25/30', 'm³', m.beton_decken_m3, p.beton_m3, '351', bBeton],
    ['01.03', 'Stahlbeton Wände C25/30', 'm³', m.beton_waende_m3, p.beton_m3, '331', bBeton],
    ['01.04', 'Schalung Decken und Wände', 'm²', m.schalung_m2, p.schalung_m2, '351', bSchalung],
    ['01.05', 'Betonstahl B500B liefern und verlegen', 'kg', m.bewehrung_kg, p.bewehrung_kg, '351', bStahl],
    ['02.01', 'Mauerwerk Außenwand d=24 cm', 'm²', s.bauart === 'mauerwerk' && !s.aufbauten?.aussen ? m.wandflaeche_aussen_netto_m2 : 0, p.mauerwerk_aussen_m2, '331'],
    ['02.02', 'Mauerwerk tragende Innenwand d=17,5 cm', 'm²', s.bauart === 'mauerwerk' && !s.aufbauten?.innen ? m.wandflaeche_innen_m2 : 0, p.mauerwerk_innen_m2, '341'],
    ['03.01', 'Stahl-Ständerwerk tragend liefern und montieren', 'kg', m.stahl_staender_kg, p.staender_kg, '331'],
    ['03.02', 'Beplankung Ständerwände beidseitig', 'm²', r2(2 * m.staender_flaeche_m2), p.beplankung_m2, '331'],
  ];
  const roh = zeilen.filter((z) => z[3] > 0).map(([oz, title, unit, quantity, unit_price, din276, eigen]) => ({
    oz, trade: 'Rohbau', title, short_text: title, unit, quantity: r2(quantity), unit_price, din276, ust_satz: 0.19,
    mengen_modus: 'handeingabe', handeingabe_grund: eigen ? 'Skizze → Mengen (Büropreis)' : 'Skizze → Mengen (Kennwerte angenommen)', preis_herkunft: eigen ? 'buero' : 'annahme',
  }));
  return [...roh, ...m.aufbau_positionen];
}

/**
 * The whole chain in one call: sketch → hull of createBuildingModel → quantities → LV positions.
 * @param {any} eingabe see skizzeNormalisieren
 * @param {{kennwerte?: Partial<typeof KENNWERTE>, preise?: Partial<typeof EINHEITSPREISE>, schichtpreise?: Record<string, {m2: number, m3: number, gewerk: string}>, buerowerte?: any[]}} [opt]
 * @returns {{skizze: Skizze, mengen: SkizzenMengen, positionen: Array<Record<string, any>>, bim_patch: {footprintM: Array<{x: number, z: number}>, storeys: number, storeyHeight: number}}}
 */
export function skizzeZuLv(eingabe, opt = {}) {
  const skizze = skizzeNormalisieren(eingabe);
  const mengen = mengenAusSkizze(skizze, opt.kennwerte, { schichtpreise: opt.schichtpreise, buerowerte: opt.buerowerte });
  const buero = rohbauPreise(opt.buerowerte);
  const texte = /** @type {Array<[keyof typeof ROHBAU_PREISE, string, string]>} */ ([['beton_m3', 'Beton', '€/m³'], ['schalung_m2', 'Schalung', '€/m²'], ['bewehrung_kg', 'Betonstahl', '€/kg']])
    .filter(([k]) => buero[k] !== undefined && opt.preise?.[k] === undefined).map(([k, name, einheit]) => `${name} ${Number(buero[k]).toLocaleString('de-DE')} ${einheit}`);
  if (texte.length) mengen.annahmen.push(`Bürowert ${texte.join(', ')}`);
  const positionen = lvAusMengen(mengen, skizze, opt.preise, buero);
  return { skizze, mengen, positionen, bim_patch: { footprintM: skizze.footprintM, storeys: skizze.storeys, storeyHeight: skizze.storeyHeight } };
}
