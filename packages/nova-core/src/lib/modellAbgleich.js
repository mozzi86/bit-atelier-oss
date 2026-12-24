// modellAbgleich.js — does the BoQ still belong to the model? (plan PLAN-MODELLABGLEICH-2026-12-23.md) The document chain starts at the BoQ, so a
// window swapped only in the model left the BoQ and the costs as they were while every document said "aktuell". The project therefore keeps
// the state of the model its BoQ was last checked against; a difference is shown until a person confirms the BoQ again. It is NOT an input
// of the documents: printing a document again must not remove the warning while the BoQ is still wrong.
//
// Data: Project.modellabgleich (additive) = {projekt_id, version, geprueft_am, weg, gruppen: {<group>: {hash, kennzahl}}}. A copied project has
// not been compared yet; another version counts as "not compared", never as a change.
//
// What counts: quantities per kind of element (classifiedElements), sizes and types of windows and doors, thicknesses, build-ups, cost group,
// trade, status. Not: positions, names, internal numbers, furniture, views, time stamps.
//
// The quantities are calculated from the record WITHOUT its references to build-ups: those are looked up in a registry and a catalogue that
// may be loaded or not, and the same record would give two results. The build-ups are compared by their stored values instead.
//
// In:  stored records only (Project, BimModel as the API returns it), so app and script agree. Out: modellGruppen(), modellAbgleich(),
//      modellNeuerAlsLv(), abgleichStempel(), abgleichSchreiben(). Pure except abgleichSchreiben(), which gets its reading and writing
//      functions.

import { aufbauById } from './bauteil/aufbauten.js';
import { DECKEN_STANDARD } from './bauteil/hoehen.js';
import { eingangDesDatensatzes } from './bauteil/regelOeffnungen.js';
import { classifiedElements } from './bimClassification.js';
import { oeffnungsGroesse, openingTypeById } from './buildingModel.js';
import { basisHash } from './csg/basisHash.js';

/** Raise it when the meaning of a fingerprint changes (also when classifiedElements counts differently). */
export const ABGLEICH_VERSION = 'modell1';

/** Groups in the order of the display; titles are German i18n keys. @type {ReadonlyArray<{id: string, titel: string}>} */
export const MODELL_GRUPPEN = Object.freeze([
  { id: 'aussenwaende', titel: 'Außenwände' }, { id: 'innenwaende', titel: 'Innenwände' }, { id: 'stuetzen', titel: 'Stützen' },
  { id: 'decken', titel: 'Bodenplatte und Decken' }, { id: 'dach', titel: 'Dach' }, { id: 'fenster', titel: 'Fenster' }, { id: 'tueren', titel: 'Türen' },
  { id: 'oeffnungen', titel: 'Öffnungen ohne Füllung' }, { id: 'treppen', titel: 'Treppen und Geländer' }, { id: 'gauben', titel: 'Gauben' },
  { id: 'vordach', titel: 'Vordächer' }, { id: 'erdbau', titel: 'Erdarbeiten' }, { id: 'raeume', titel: 'Räume' }, { id: 'raumaufteilung', titel: 'Raumaufteilung' },
]);

/** @typedef {{hash: string, kennzahl: string}} GruppenStand */
/** @typedef {Record<string, GruppenStand>} Gruppen only the groups the model has */
/** @typedef {'unbekannt'|'kein_modell'|'nie'|'gleich'|'anders'} AbgleichStatus */
/**
 * @typedef {object} Abgleich
 * @property {AbgleichStatus} status
 * @property {string|null} geprueft_am ISO time stamp of the last check
 * @property {Array<{gruppe: string, titel: string, vorher: string, nachher: string}>} aenderungen vorher === nachher = changed in detail
 * @property {Gruppen} gruppen the model as it is now
 */

const ART = /** @type {Record<string, string>} */ ({ 'wall-hull': 'aussenwaende', 'wall-inner': 'innenwaende', column: 'stuetzen', floorplate: 'decken', slab: 'decken',
  roof: 'dach', window: 'fenster', door: 'tueren', stair: 'treppen', railing: 'treppen', dormer: 'gauben', canopy: 'vordach', earthwork: 'erdbau', zone: 'raeume' });
/** References resolved through the registry of build-ups or the catalogue. */
const VERWEISE = new Set(['composite', 'katalog_typ', 'envComposite']);
const LISTEN = ['customWalls', 'customColumns', 'customWindows', 'envOpenings', 'customZones', 'customSlabs', 'customRoofs', 'customStairs', 'gauben', 'vordaecher'];
/** Stored values of an opening that change what is built, besides type and size. */
const OEFFNUNG_FELDER = ['verglasung', 'rahmen', 'glas_art', 'material', 'katalog_typ', 'absturzhoehe'];

const arr = (/** @type {any} */ v) => (Array.isArray(v) ? v : []);
const wert = (/** @type {any} */ v) => (v === undefined || v === '' ? null : v);
const zahl = (/** @type {any} */ v) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? n : null; };
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
const de = (/** @type {number} */ v, stellen = 2) => v.toLocaleString('de-DE', { maximumFractionDigits: stellen });
const meter = (/** @type {number} */ v) => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eigenerUmriss = (/** @type {any} */ m) => arr(m?.footprintM).length >= 3;

/** The record without references (see file head). @param {any} v @returns {any} */
function ohneVerweise(v) {
  if (Array.isArray(v)) return v.map(ohneVerweise);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !VERWEISE.has(k)).map(([k, x]) => [k, ohneVerweise(x)]));
}
/** A workshop layer without the marks of saving. @param {any} v @returns {any} */
function ohneMarken(v) {
  if (Array.isArray(v)) return v.map(ohneMarken);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !/^(updatedAt|version|schemaVersion|schema_version)$/.test(k)).map(([k, x]) => [k, ohneMarken(x)]));
}

/** Build-up of an element as stored: the reference, and the layers when it is one of the project. @param {any} m @param {any} ref */
function aufbauWert(m, ref) {
  if (!ref) return null;
  const eigen = m?.aufbauten_layer?.aufbauten?.[ref];
  return eigen ? { ref, schichten: arr(eigen.skins).map((s) => [wert(s?.material), zahl(s?.thickness)]), rand: zahl(eigen.deckenrand_m) } : { ref };
}
/** For the text only, never compared. @param {any} ref @param {number|null} dicke_m */
const aufbauText = (ref, dicke_m) => (ref ? aufbauById(ref)?.name || String(ref) : dicke_m ? `${de(dicke_m * 100, 1)} cm` : '');

/** Is there anything of the user's own in the record? @param {any} m */
const hatModell = (m) => Boolean(m) && (eigenerUmriss(m) || LISTEN.some((k) => arr(m[k]).length > 0) || m.werkstatt_layer?.angewendet === true);

/**
 * The state of the model, one fingerprint and one line for a person per group.
 * @param {any} modell BimModel record or null
 * @returns {Gruppen}
 */
export function modellGruppen(modell) {
  if (!hatModell(modell)) return {};
  const m = modell;
  /** drawn elements by the id classifiedElements gives them @type {Map<string, any>} */
  const roh = new Map();
  for (const [liste, id] of /** @type {Array<[string, string]>} */ ([['customWalls', 'wall'], ['customColumns', 'column'], ['customSlabs', 'slab'], ['customRoofs', 'roof'],
    ['customStairs', 'stair'], ['gauben', 'gaube'], ['vordaecher', 'vordach']])) arr(m[liste]).forEach((e, i) => roh.set(`${id}-${e?._idx ?? i}`, e));

  /** @type {Map<string, Map<string, {text: string, detail: any, mengen: Record<'area'|'volume'|'length'|'count', number[]>}>>} */
  const gruppen = new Map();
  const zaehle = (/** @type {string} */ gruppe, /** @type {string} */ text, /** @type {any} */ detail, /** @type {any} */ mengen) => {
    let g = gruppen.get(gruppe);
    if (!g) { g = new Map(); gruppen.set(gruppe, g); }
    const k = basisHash(detail, { version: 'art' });
    let z = g.get(k);
    if (!z) { z = { text, detail, mengen: { area: [], volume: [], length: [], count: [] } }; g.set(k, z); }
    for (const f of /** @type {const} */ (['area', 'volume', 'length', 'count'])) z.mengen[f].push(Number(mengen?.[f]) || 0);
  };

  // windows, doors, plain holes: the quantity list knows neither type nor size, so they are read from the record
  for (const o of [...arr(m.customWindows), ...arr(m.envOpenings)]) {
    if (!o) continue;
    const typ = openingTypeById(o.kind, o.typeId), { w, h } = oeffnungsGroesse(o);
    const gruppe = o.kind === 'oeffnung' ? 'oeffnungen' : o.kind === 'door' ? 'tueren' : 'fenster';
    zaehle(gruppe, `${gruppe === 'oeffnungen' ? 'Öffnung' : typ.name} ${meter(w)} × ${meter(h)} m`,
      { typ: typ.id, w: r2(w), h: r2(h), kg: wert(o.kg) ?? null, gewerk: wert(o.gewerk) ?? null, status: wert(o.status) ?? null, felder: OEFFNUNG_FELDER.map((k) => wert(o[k]) ?? null) }, { count: 1 });
  }

  for (const e of classifiedElements(ohneVerweise(m), null)) {
    const gruppe = ART[e.kind], id = String(e.id);
    // drawn openings: see above. Without an outline the list invents a house (hull-…). The demolished part of a wall follows from wall and window.
    if (!gruppe || /^(env-)?(window|door)-/.test(id) || id.startsWith('oeffnung-abbruch-') || (id.startsWith('hull-') && !eigenerUmriss(m))) continue;
    const huelle = id.startsWith('hull-'), el = roh.get(id) || {};
    let ref = el.katalog_typ || el.composite || null, dicke = zahl(el.thickness ?? el.dicke_m ?? el.size), text = '';
    /** @type {any} */
    let mehr = null;
    if (id === 'hull-wall') { ref = m.envComposite || null; dicke = ref ? null : zahl(m.envThickness) ?? 0.3; }
    else if (id === 'hull-slab') dicke = zahl(m.huelle_decke_dicke_m) ?? DECKEN_STANDARD.huelle.dicke_m;
    if (e.kind === 'floorplate') text = 'Bodenplatte';
    else if (e.kind === 'roof') {
      const form = huelle ? m.dachform || 'flach' : null, neigung = form && form !== 'flach' ? zahl(m.dachneigung) ?? 30 : null;
      mehr = { form, neigung };
      text = form && form !== 'flach' ? `${form[0].toUpperCase()}${form.slice(1)}dach ${de(neigung ?? 0, 1)}°` : 'Dach';
    } else if (id === 'auto-door') {
      const t = eingangDesDatensatzes(m);
      mehr = { w: zahl(t?.width), h: zahl(t?.height) };
      text = `Hauseingang ${meter(t?.width ?? 0)} × ${meter(t?.height ?? 0)} m`;
    } else if (e.kind === 'window') text = 'Regelfenster';
    else if (e.kind === 'railing') text = 'Geländer';
    else if (e.kind === 'dormer') { text = 'Gaube'; mehr = { fenster: wert(el.fenster) ?? null, dachform: wert(el.dachform ?? el.form) ?? null }; }
    else if (e.kind === 'canopy') text = 'Vordach';
    else if (e.kind === 'stair') text = 'Treppe';
    else if (e.kind === 'zone') text = 'Räume';
    else if (e.kind === 'earthwork') text = id.endsWith('abtrag') ? 'Abtrag' : 'Auftrag';
    else text = `${e.kind === 'slab' ? 'Decke ' : ''}${aufbauText(ref, dicke) || 'ohne Aufbau'}`;
    zaehle(gruppe, text, { art: e.kind, erde: e.kind === 'earthwork' ? id : null, kg: e.kg ?? null, gewerk: e.gewerk ?? null, status: e.status ?? null,
      schicht: arr(el.schicht).length || typeof el.schicht === 'string' ? el.schicht : null, schicht_status: wert(el.schicht_status) ?? null,
      material: [wert(e.material_schluessel) ?? null, e.materialien ?? null, wert(el.material) ?? null], aufbau: aufbauWert(m, ref), dicke, mehr }, e.mengen);
  }

  /** @type {Gruppen} */
  const aus = {};
  for (const { id } of MODELL_GRUPPEN) {
    const g = gruppen.get(id);
    if (!g) continue;
    // summed in the order of size: the same elements in another order give the same sum
    const zeilen = [...g.entries()].map(([k, z]) => {
      const [area, volume, length, count] = (/** @type {const} */ (['area', 'volume', 'length', 'count'])).map((f) => r2([...z.mengen[f]].sort((a, b) => a - b).reduce((s, v) => s + v, 0)));
      return { k, text: z.text, area, volume, length, count };
    }).sort((a, b) => (a.k < b.k ? -1 : 1));
    // the project's glazing holds for every window without its own
    const glas = id === 'fenster' && m.verglasung && Object.keys(m.verglasung).length ? m.verglasung : null;
    aus[id] = { hash: basisHash({ zeilen: zeilen.map(({ text, ...z }) => z), glas }, { version: `${ABGLEICH_VERSION}|${id}` }), kennzahl: kennzahl(id, zeilen) };
  }
  if (m.werkstatt_layer?.angewendet === true) {
    aus.raumaufteilung = { hash: basisHash([ohneMarken(m.werkstatt_layer), m.footprintM, m.storeys, m.storeyHeight, m.achseM], { version: `${ABGLEICH_VERSION}|raumaufteilung` }), kennzahl: 'angewendet' };
  }
  return aus;
}

const STUECK = new Set(['stuetzen', 'fenster', 'tueren', 'oeffnungen', 'treppen', 'gauben', 'vordach']);
/** One line: "4 × Dreiflügelig 2,70 × 1,40 m, 2 × …"; equal texts are added up, at most four are named. @param {string} gruppe @param {any[]} zeilen */
function kennzahl(gruppe, zeilen) {
  /** @type {Map<string, {area: number, volume: number, length: number, count: number}>} */
  const je = new Map();
  for (const z of zeilen) { const s = je.get(z.text) || { area: 0, volume: 0, length: 0, count: 0 }; for (const f of /** @type {const} */ (['area', 'volume', 'length', 'count'])) s[f] += z[f]; je.set(z.text, s); }
  const teile = [...je.entries()].sort((a, b) => a[0].localeCompare(b[0], 'de')).map(([text, s]) => (gruppe === 'erdbau' ? `${text} ${de(s.volume, 1)} m³`
    : STUECK.has(gruppe) && s.count ? `${de(s.count)} × ${text}` : s.area ? `${text} ${de(s.area, 1)} m²` : `${text} ${de(s.length, 1)} m`));
  return teile.length > 4 ? `${teile.slice(0, 4).join(', ')} und ${teile.length - 4} weitere` : teile.join(', ');
}

/**
 * Compares the model with the state the BoQ was last checked against.
 * @param {any} projekt stored Project @param {any} modell BimModel record, null = the project has none, undefined = not loaded
 * @returns {Abgleich}
 */
export function modellAbgleich(projekt, modell) {
  const s = projekt?.modellabgleich;
  const gilt = s && s.projekt_id === projekt.id && s.version === ABGLEICH_VERSION && s.gruppen ? s : null;
  const kopf = { geprueft_am: gilt?.geprueft_am ?? null, aenderungen: [], gruppen: {} };
  if (modell === undefined) return { ...kopf, status: 'unbekannt' };
  const gruppen = modellGruppen(modell);
  if (!gilt) return { ...kopf, gruppen, status: Object.keys(gruppen).length ? 'nie' : 'kein_modell' };
  const aenderungen = MODELL_GRUPPEN.filter(({ id }) => gilt.gruppen[id]?.hash !== gruppen[id]?.hash)
    .map(({ id, titel }) => ({ gruppe: id, titel, vorher: gilt.gruppen[id]?.kennzahl ?? 'keine', nachher: gruppen[id]?.kennzahl ?? 'keine' }));
  return { ...kopf, gruppen, aenderungen, status: aenderungen.length ? 'anders' : 'gleich' };
}

/**
 * Does the model differ from the state the BoQ was last checked against? Only a known difference counts: a project that was never
 * compared, a model that is not loaded and a project without a model give false — nothing warns without a state to compare with.
 * Used by the legend of the cost lens (the amounts are those of the BoQ).
 * @param {any} projekt stored Project @param {any} modell BimModel record, null = the project has none, undefined = not loaded
 * @returns {boolean}
 */
export function modellNeuerAlsLv(projekt, modell) {
  return Boolean(projekt) && modellAbgleich(projekt, modell).status === 'anders';
}

/**
 * The field to store after a check. The groups are those the person saw, not today's: a change made meanwhile shows up again.
 * @param {any} projekt @param {Gruppen} gruppen @param {{weg: 'app'|'skript'|'harness', jetzt: string}} e
 */
export const abgleichStempel = (projekt, gruppen, { weg, jetzt }) => ({ projekt_id: projekt.id, version: ABGLEICH_VERSION, geprueft_am: jetzt, weg, gruppen });

/**
 * Stores a check on the freshly read project; a conflict (status 409) is tried once more.
 * @param {Gruppen} gruppen @param {{weg: 'app'|'skript'|'harness', jetzt: string}} e
 * @param {{lesen: () => Promise<any>, schreiben: (patch: {modellabgleich: any}, stand: string|null) => Promise<any>}} zugriff stand = updated_date the write builds on
 * @returns {Promise<any>} answer of schreiben()
 */
export async function abgleichSchreiben(gruppen, e, { lesen, schreiben }) {
  for (let versuch = 1; ; versuch += 1) {
    const projekt = await lesen();
    try {
      return await schreiben({ modellabgleich: abgleichStempel(projekt, gruppen, e) }, projekt.updated_date ?? null);
    } catch (f) {
      if (/** @type {any} */ (f)?.status !== 409 || versuch > 1) throw f;
    }
  }
}
