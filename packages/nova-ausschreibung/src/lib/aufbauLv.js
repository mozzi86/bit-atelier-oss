// aufbauLv.js — build-ups of the component library in the chain sketch → quantities → LV (22.12.2026, PLAN-10X "Bürobibliothek"
// item 2): a wall, slab or roof type of the catalogue (@core/lib/bauteil/katalog, base stock + office types) becomes LV positions
// per layer instead of the fixed building method of skizzeZuLv.js. Nobody types a build-up again that the library already has.
//
// The catalogue states layers, thicknesses and material classes, but no prices and no reinforcement. SCHICHTPREISE fills that gap
// per material class; every value is [ASSUMED] (office rules of thumb 12/2026, not from a price database) and is meant to be
// replaced by offers in the LV. A class without a rate gives a position with price 0 and is named in `ohnePreis`, never guessed.
//
// Office rates (22.12.2026, @core/lib/bauteil/aufbauKennwerte.js) replace the assumption: the layers then share the office's €/m² in
// the proportion of the assumed layer prices, so trades and cost groups stay apart and the sum is the office price.
//
// Concrete layers are not positions here: they are returned as m³ / formwork and join the concrete positions of skizzeZuLv.
//
// In:  type reference ("ks-wdvs-42-cm" or "…@1"), area in m². The catalogue must be loaded (await ladeKatalog()).
// Out: BAUTEILE, SCHICHTPREISE, aufbauTypen(), aufbauLesen(), aufbauMengen(),
//      aufbautenPatch() (the chosen types in the BimModel). Pure — no React, no API.

import { katalogTyp, katalogTypen, katalogBaustoff, katalogGeladen, katalogAufbau } from '@core/lib/bauteil/katalog/index.js';
import { newProjektAufbauId } from '@core/lib/bauteil/aufbauten.js';

/** @typedef {'aussen'|'innen'|'decke'|'dach'} BauteilArt */
/** @typedef {{baustoff: string, name: string, klasse: string, dicke_m: number, kern: boolean, staenderwerk?: {profil?: string, achsabstand_m?: number}}} LvSchicht */
/** @typedef {{ref: string, name: string, dicke_m: number, schichten: LvSchicht[], kern_angenommen?: boolean}} LvAufbau kern_angenommen = the type names no load-bearing layer, `kern` is a guess for the cost groups */

/**
 * Element kinds: IFC class, LV section, and the DIN 276 (2018) groups of the core, the layers before it (outside / top) and the
 * layers behind it (inside / soffit). The catalogue lists slabs and roofs from top to bottom, walls from outside to inside.
 * @type {Readonly<Record<BauteilArt, {name: string, klassen: string[], abschnitt: string, kg: [string, string, string]}>>}
 */
export const BAUTEILE = Object.freeze({
  aussen: { name: 'Außenwand', klassen: ['IfcWall'], abschnitt: '04', kg: ['331', '335', '336'] },
  innen: { name: 'tragende Innenwand', klassen: ['IfcWall'], abschnitt: '05', kg: ['341', '345', '345'] },
  decke: { name: 'Decke', klassen: ['IfcSlab'], abschnitt: '06', kg: ['351', '353', '354'] },
  dach: { name: 'Dach', klassen: ['IfcSlab', 'IfcRoof'], abschnitt: '07', kg: ['361', '363', '364'] },
});

/**
 * Unit price of a layer = `m2` (labour, per m²) + `m3` × thickness (material), euros net. [ASSUMED] office values 12/2026.
 * Masonry is set so that 24 cm costs what EINHEITSPREISE.mauerwerk_aussen_m2 says (45 + 210 × 0.24 ≈ 95).
 * @type {Readonly<Record<string, {m2: number, m3: number, gewerk: string}>>}
 */
export const SCHICHTPREISE = Object.freeze({
  mauerwerk: { m2: 45, m3: 210, gewerk: 'Rohbau' },
  leichtbeton: { m2: 45, m3: 190, gewerk: 'Rohbau' },
  putz: { m2: 18, m3: 400, gewerk: 'Putzarbeiten' },
  daemmung_hart: { m2: 12, m3: 180, gewerk: 'Dämmarbeiten' },
  daemmung_weich: { m2: 8, m3: 90, gewerk: 'Dämmarbeiten' },
  holz: { m2: 15, m3: 900, gewerk: 'Holzbau' },
  holzwerkstoff: { m2: 8, m3: 900, gewerk: 'Holzbau' },
  gipsplatte: { m2: 14, m3: 600, gewerk: 'Trockenbau' },
  estrich: { m2: 6, m3: 250, gewerk: 'Estricharbeiten' },
  keramik: { m2: 55, m3: 500, gewerk: 'Fliesenarbeiten' },
  abdichtung: { m2: 8, m3: 0, gewerk: 'Abdichtungsarbeiten' },
  bitumen: { m2: 20, m3: 0, gewerk: 'Abdichtungsarbeiten' },
  kunststoff: { m2: 35, m3: 0, gewerk: 'Bodenbelagarbeiten' },
  textil: { m2: 35, m3: 0, gewerk: 'Bodenbelagarbeiten' },
  dachdeckung: { m2: 45, m3: 0, gewerk: 'Dachdeckungsarbeiten' },
  erdreich: { m2: 3, m3: 60, gewerk: 'Dachdeckungsarbeiten' },
});

/** Facing brick costs more labour than plain masonry. [ASSUMED] */
const PREIS_JE_BAUSTOFF = Object.freeze(/** @type {Record<string, {m2: number, m3: number, gewerk: string}>} */ ({
  'vormauerziegel-540': { m2: 95, m3: 210, gewerk: 'Rohbau' },
}));

/** Metal stud frame of a layer (`staenderwerk`), € per m² wall. [ASSUMED] */
const STAENDER_M2 = 22;

const BETON = new Set(['stahlbeton', 'beton']);
/** Material classes that carry a timber slab. */
const HOLZ = new Set(['holz', 'holzwerkstoff']);
/** Screed, impact sound insulation and parquet lie on a slab, never in its core. @param {{baustoff: string, name: string, klasse: string}} s */
const istBodenaufbau = (s) => s.klasse === 'estrich' || /parkett|trittschall/i.test(`${s.baustoff} ${s.name}`);
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
/** 0.0125 → "1,25 cm", 0.24 → "24 cm" @param {number} d_m */
const cm = (d_m) => `${(Math.round(d_m * 10000) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 })} cm`;
/** Catalogue names end in a priority number ("Kalksandstein_635") that means nothing in an LV. @param {string} n */
const lvName = (n) => n.replace(/_\d+(_\d+)?$/, '').trim();

/**
 * Types the library offers for an element kind, office types first. Outer walls leave out types marked as internal and inner
 * walls those marked as external; roofs and storey slabs are told apart by the IFC PredefinedType.
 * @param {BauteilArt} art
 * @returns {import('@core/lib/bauteil/katalog/index.js').KatalogTyp[]} empty while the catalogue is not loaded
 */
export function aufbauTypen(art) {
  const b = BAUTEILE[art];
  const buero = (/** @type {any} */ t) => (t.herkunft === 'buero' ? 0 : 1);
  return katalogTypen().filter((t) => {
    if (!b.klassen.includes(t.klasse) || !t.schichten?.some((s) => s.dicke_m > 0)) return false;
    // a dry wall on a metal stud frame that the catalogue marks as not load-bearing is neither outer nor load-bearing inner wall
    if (t.klasse === 'IfcWall' && t.pset_common?.LoadBearing === false && t.schichten.some((s) => s.staenderwerk)) return false;
    const extern = t.pset_common?.IsExternal;
    if (art === 'aussen') return extern !== false;
    if (art === 'innen') return extern !== true;
    const dach = t.klasse === 'IfcRoof' || t.predefined_type === 'ROOF';
    return art === 'dach' ? dach : !dach;
  }).sort((x, y) => buero(x) - buero(y));
}

/**
 * First and last layer of the core of a slab type that names none (finding BIB-6): its concrete and timber
 * layers below the floor build-up, so parquet (also class "holz"), screed, foil and impact sound insulation stay floor covering
 * (KG 353). Layers with a finish role are never the core.
 * @param {Array<{baustoff: string, name: string, klasse: string}>} schichten top to bottom
 * @param {Array<string|null|undefined>} rollen role per layer
 * @returns {[number, number]|null} null = neither concrete nor timber found
 */
function deckenkern(schichten, rollen) {
  const boden = schichten.reduce((a, s, i) => (istBodenaufbau(s) ? i : a), -1);
  const lagen = (/** @type {Set<string>} */ klassen, /** @type {number} */ ab) => schichten.flatMap((s, i) => (
    i >= ab && klassen.has(s.klasse) && !/finish$/i.test(rollen[i] || '') ? [i] : []));
  const tragend = lagen(new Set([...BETON, ...HOLZ]), boden + 1);
  const kern = tragend.length ? tragend : lagen(BETON, 0);
  return kern.length ? [kern[0], kern[kern.length - 1]] : null;
}

/**
 * Reads a library type for an element kind. Library first: an unknown reference is refused with the types that would fit, a
 * build-up is never made up on the way.
 * @param {string} ref catalogue reference
 * @param {BauteilArt} art
 * @returns {LvAufbau}
 */
export function aufbauLesen(ref, art) {
  const b = BAUTEILE[art];
  if (!katalogGeladen()) throw new Error('Bauteilkatalog ist nicht geladen');
  const t = katalogTyp(ref);
  if (!t || t.rohling || !b.klassen.includes(t.klasse) || !t.schichten?.length) {
    const passend = aufbauTypen(art).map((x) => x.schluessel).join(', ');
    throw new Error(`Aufbau „${ref}“ für ${b.name} steht nicht in der Bibliothek. Passende Typen: ${passend || 'keine'}`);
  }
  const roh = t.schichten.map((s) => {
    const m = katalogBaustoff(s.baustoff);
    return { baustoff: s.baustoff, name: lvName(m?.name || s.baustoff), klasse: m?.werkstoffklasse || 'sonstiges', dicke_m: Number(s.dicke_m) || 0,
      kern: s.rolle === 'LoadBearing', ...(s.staenderwerk ? { staenderwerk: /** @type {any} */ (s.staenderwerk) } : {}) };
  });
  // a type without a stated core (timber frame, dry wall): everything between the outermost and the innermost layer is the core,
  // for a slab only its concrete or timber layers (deckenkern)
  const kern_angenommen = !roh.some((s) => s.kern);
  if (kern_angenommen) {
    const decke = art === 'decke' ? deckenkern(roh, t.schichten.map((s) => s.rolle)) : null;
    const [von, bis] = decke || (roh.length < 3 ? [0, roh.length - 1] : [1, roh.length - 2]);
    roh.forEach((s, i) => { s.kern = i >= von && i <= bis; });
  }
  return { ...(kern_angenommen ? { kern_angenommen } : {}), ref: `${t.schluessel}@${t.version}`, name: t.kurzname || t.schluessel, dicke_m: roh.reduce((a, s) => a + s.dicke_m, 0), schichten: roh };
}

/**
 * Spreads the office price per m² over the positions of a build-up, in the proportion of their assumed prices (equal shares when
 * none has one). The rounding rest goes to the most expensive position that covers the area once, so the sum per m² is exact.
 * @param {Array<{quantity: number, unit_price: number}>} zeilen changed in place
 * @param {number} flaeche_m2
 * @param {number} ep_m2
 */
function preisVerteilen(zeilen, flaeche_m2, ep_m2) {
  const lagen = (/** @type {{quantity: number}} */ z) => Math.round(z.quantity / flaeche_m2);
  const summe = () => zeilen.reduce((a, z) => a + z.unit_price * lagen(z), 0);
  const alt = summe();
  const n = zeilen.reduce((a, z) => a + lagen(z), 0);
  for (const z of zeilen) z.unit_price = r2(alt > 0 ? (z.unit_price / alt) * ep_m2 : ep_m2 / n);
  const einfach = zeilen.filter((z) => lagen(z) === 1).sort((a, b) => b.unit_price - a.unit_price)[0];
  if (einfach) einfach.unit_price = r2(einfach.unit_price + ep_m2 - summe());
}

/**
 * LV positions of a build-up over an area. Equal layers (two boards of the same kind in one group) become one position with the
 * summed area; air layers cost nothing and are left out.
 * @param {LvAufbau} aufbau
 * @param {BauteilArt} art
 * @param {number} flaeche_m2
 * @param {{schichtpreise?: Record<string, {m2: number, m3: number, gewerk: string}>, ep_m2?: number}} [opt] own rates over SCHICHTPREISE;
 *   ep_m2: office price per m² for all layers without concrete
 * @returns {{positionen: Array<Record<string, any>>, beton_m3: number, bewehrt_m3: number, mauerwerk_m2: number, ohnePreis: string[]}}
 */
export function aufbauMengen(aufbau, art, flaeche_m2, opt = {}) {
  const b = BAUTEILE[art];
  const preise = { ...SCHICHTPREISE, ...(opt.schichtpreise || {}) };
  const ersterKern = aufbau.schichten.findIndex((s) => s.kern);
  /** @type {Map<string, {title: string, trade: string, quantity: number, unit_price: number, din276: string}>} */
  const zeilen = new Map();
  /** @type {string[]} */
  const ohnePreis = [];
  let beton_m3 = 0;
  let bewehrt_m3 = 0;
  let mauerwerk_m2 = 0;
  const dazu = (/** @type {string} */ title, /** @type {string} */ trade, /** @type {number} */ ep, /** @type {string} */ din276) => {
    const k = `${din276}|${title}`;
    const z = zeilen.get(k);
    if (z) z.quantity += flaeche_m2;
    else zeilen.set(k, { title, trade, quantity: flaeche_m2, unit_price: r2(ep), din276 });
  };
  aufbau.schichten.forEach((s, i) => {
    const kg = s.kern ? b.kg[0] : i < ersterKern ? b.kg[1] : b.kg[2];
    if (s.staenderwerk) {
      const a = s.staenderwerk.achsabstand_m;
      dazu(`Ständerwerk ${s.staenderwerk.profil || ''}${a ? ` a=${cm(a)}` : ''}, ${b.name}`.replace('  ', ' '), 'Trockenbau', STAENDER_M2, kg);
    }
    if (s.klasse === 'luft') return;
    if (s.kern && s.klasse === 'mauerwerk') mauerwerk_m2 += flaeche_m2;
    if (BETON.has(s.klasse) && s.dicke_m > 0) {
      beton_m3 += flaeche_m2 * s.dicke_m;
      if (s.klasse === 'stahlbeton') bewehrt_m3 += flaeche_m2 * s.dicke_m;
      return;
    }
    const p = PREIS_JE_BAUSTOFF[s.baustoff] && !opt.schichtpreise?.[s.klasse] ? PREIS_JE_BAUSTOFF[s.baustoff] : preise[s.klasse];
    if (!p && !ohnePreis.includes(s.name)) ohnePreis.push(s.name);
    dazu(`${s.name}${s.dicke_m > 0 ? ` d=${cm(s.dicke_m)}` : ''}, ${b.name}`, p?.gewerk || 'Ausbau', p ? p.m2 + p.m3 * s.dicke_m : 0, kg);
  });
  const eigen = opt.ep_m2 !== undefined && zeilen.size > 0 && flaeche_m2 > 0;
  if (eigen) preisVerteilen([...zeilen.values()], flaeche_m2, /** @type {number} */ (opt.ep_m2));
  const positionen = [...zeilen.values()].map((z, i) => ({
    oz: `${b.abschnitt}.${String(i + 1).padStart(2, '0')}`, trade: z.trade, title: z.title, short_text: z.title, unit: 'm²', quantity: r2(z.quantity),
    unit_price: z.unit_price, din276: z.din276, ust_satz: 0.19, mengen_modus: 'handeingabe',
    handeingabe_grund: `Skizze → Mengen, Aufbau ${aufbau.ref} (${eigen ? 'Büropreis' : 'Kennwerte angenommen'})`, preis_herkunft: eigen ? 'buero' : 'annahme',
  }));
  return { positionen: positionen.filter((p) => p.quantity > 0), beton_m3, bewehrt_m3, mauerwerk_m2, ohnePreis: eigen ? [] : ohnePreis };
}

/**
 * BimModel patch that brings the chosen library types into the model, so plan, 3D, IFC and building physics know what the LV prices:
 * - every type becomes a project copy of its layers in `aufbauten_layer` (where the inspector's "Als Projektaufbau kopieren" writes to)
 *   and can be picked for drawn walls and slabs;
 * - the outer wall is set as build-up of the hull (`envComposite`);
 * - the storey slab gives the hull slabs their structural thickness (`huelle_decke_dicke_m`), but only from layers the type itself calls
 *   load-bearing; a type without one (suspended timber slab) leaves the thickness of the hull as it is (finding BIB-6). The model has ONE thickness for all hull
 *   slabs and no layers on them, so the roof type stays a build-up to pick; load-bearing inner walls are a length in the sketch and
 *   have no place in the plan until they are drawn.
 * A copy names its type in `basiert_auf`; an unchanged copy of the same type is used again, one the user edited is left alone.
 * @param {Partial<Record<BauteilArt, LvAufbau>>} aufbauten types of the sketch (aufbauLesen)
 * @param {{aufbauten?: Record<string, any>}|null|undefined} layer stored `aufbauten_layer` value of the project
 * @returns {{envComposite?: string, huelle_decke_dicke_m?: number, aufbauten_layer?: Record<string, any>}} empty without a type;
 *   `aufbauten_layer` only when a copy was added
 */
export function aufbautenPatch(aufbauten, layer) {
  const eintraege = { ...(layer?.aufbauten || {}) };
  /** @type {ReturnType<typeof aufbautenPatch>} */
  const patch = {};
  let neu = false;
  for (const art of /** @type {BauteilArt[]} */ (Object.keys(BAUTEILE))) {
    const gelesen = aufbauten?.[art];
    if (!gelesen) continue;
    const a = katalogAufbau(katalogTyp(gelesen.ref));
    if (!a) throw new Error(`Aufbau „${gelesen.ref}“ hat keine Schichten mit Dicke`);
    let id = Object.entries(eintraege).find(([, e]) => e?.basiert_auf === gelesen.ref && JSON.stringify(e.skins) === JSON.stringify(a.skins))?.[0];
    if (!id) {
      id = newProjektAufbauId({ aufbauten: eintraege });
      eintraege[id] = { name: a.name, basiert_auf: gelesen.ref, skins: a.skins };
      neu = true;
    }
    if (art === 'aussen') patch.envComposite = id;
    if (art === 'decke' && !gelesen.kern_angenommen) patch.huelle_decke_dicke_m = Math.round(gelesen.schichten.reduce((s, x) => s + (x.kern ? x.dicke_m : 0), 0) * 1000) / 1000;
  }
  if (neu) patch.aufbauten_layer = { ...(layer || {}), aufbauten: eintraege };
  return patch;
}
