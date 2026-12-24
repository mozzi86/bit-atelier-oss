// kostenBrille.js — the cost lens of the BIM studio's 3D view (user 23.12.2026): from "cost per classified element" (the cost source,
// @ava/lib/kostenJeBauteil.js) to "cost per mesh of the scene". The amount is shown as a repeated pattern on the surface (user 23.12.2026, wish W-1223-05: no floating tags).
//
// Why a second step: the element list of the quantities (classifiedElements) is coarser than the scene. The generated hull is ONE
// element there ("hull-wall", "hull-slab"), but one mesh per storey and footprint edge / per slab in 3D; rule windows are one element
// each, but carry no index on their mesh. So amounts are passed on to mesh keys: split by wall area and slab area, or summed per wall
// edge. An element the studio does not draw (earthworks, workshop walls, a hull element without its meshes) keeps its amount in a list of its
// own — the legend shows it as "im Modell nicht gezeichnet", it is never spread over other meshes.
//
// In:  the elements with an amount (KostenVerteilung.bauteile), hull walls and slabs of the plan model (createBuildingModel), the
//      userData of a mesh, optionally the elements' areas, a selection entry. Out: netzSchluessel(), netzSchluesselAusAuswahl(), kostenAufNetze(), nichtGezeichnet(). Euros, m². Pure.

/**
 * @typedef {object} NetzKosten the amount one mesh key carries
 * @property {string} schluessel mesh key (netzSchluessel)
 * @property {number} betrag euros, cents
 * @property {number} flaeche area behind the amount, m² (0 = the elements have none: pieces such as windows, columns)
 * @property {number|null} je_m2 betrag / flaeche, euros per m², cents; null without an area
 * @property {string|null} kg cost group (three digits) of the largest share — the colour of the "Kostengruppe" scale
 * @property {string[]} bauteil_ids classified elements behind the key
 * @property {Array<{position_id: string|null, oz: string, titel: string, kg: string|null, herkunft: string, betrag: number}>} anteile
 *   the positions on this mesh, largest first; betrag euros, cents
 */

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * Key of the element a studio mesh shows, for the cost lens. Meshes of one element share a key (layers of a wall, parts of a dormer
 * or stair, all parts of the global roof).
 * @param {any} ud userData of the mesh (layer, kind, id, level, edge, scope, teil, kehlbalkenlage)
 * @returns {string|null} null = the mesh never carries an amount (parapet, chimney, light well, penetration, helpers)
 */
export function netzSchluessel(ud) {
  const kind = ud?.kind;
  if (!kind) return null;
  if (kind === 'wallShell') return `wallShell|${ud.level}|${ud.edge}`;
  if (kind === 'slab') return `slab|${ud.level}|${ud.kehlbalkenlage ? 'k' : ''}`;
  if (kind === 'globalroof') return 'dach';
  if (kind === 'gaube' || kind === 'vordach') return ud.id === undefined ? null : `${kind}|${ud.id}`;
  if (kind === 'stair') return ud.id === undefined ? null : ud.teil === 'gelaender' ? `stair|${ud.id}|gelaender` : `stair|${ud.id}`;
  if (kind === 'wall' || kind === 'column' || kind === 'cslab' || kind === 'croof' || kind === 'zone') return ud.id === undefined ? null : `${kind}|${ud.id}`;
  if (ud.layer === 'openings' && (kind === 'window' || kind === 'door')) {
    if (ud.scope === 'auto') return kind === 'door' ? 'auto-door' : `auto|${ud.level}|${ud.edge}`;
    if (ud.id === undefined) return null;
    return ud.scope === 'env' ? `env|${ud.id}` : `custom|${ud.id}`;
  }
  return null;
}

/** Classified element id → mesh key, for every element that is one mesh (or one group of meshes). First match wins. */
const ID_REGELN = Object.freeze(/** @type {ReadonlyArray<readonly [RegExp, (m: RegExpExecArray) => string]>} */ ([
  [/^wall-(.+)$/, (m) => `wall|${m[1]}`],
  [/^column-(.+)$/, (m) => `column|${m[1]}`],
  [/^slab-(.+)$/, (m) => `cslab|${m[1]}`],
  [/^roof-(.+)$/, (m) => `croof|${m[1]}`],
  [/^zone-(.+)$/, (m) => `zone|${m[1]}`],
  [/^stair-(.+)-gelaender$/, (m) => `stair|${m[1]}|gelaender`],
  [/^stair-(.+)-podest$/, (m) => `stair|${m[1]}`], // the landing is part of the stair's meshes
  [/^stair-(.+)$/, (m) => `stair|${m[1]}`],
  [/^gaube-(.+)$/, (m) => `gaube|${m[1]}`],
  [/^vordach-(.+)$/, (m) => `vordach|${m[1]}`],
  [/^env-(?:window|door)-(.+)$/, (m) => `env|${m[1]}`],
  [/^(?:window|door)-(.+)$/, (m) => `custom|${m[1]}`],
  [/^auto-window-(-?\d+)-(\d+)-\d+$/, (m) => `auto|${m[1]}|${m[2]}`], // rule windows: summed per storey and footprint edge
  [/^auto-door$/, () => 'auto-door'],
  [/^hull-roof$/, () => 'dach'],
]));

/** Area of a polygon in the ground plane, m². @param {Array<{x: number, z: number}>|undefined} pts @returns {number} */
function polygonFlaeche(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    s += a.x * b.z - b.x * a.z;
  }
  return Math.abs(s) / 2;
}

/**
 * Mesh keys of one classified element with their share of its amount (shares sum to 1); empty = the studio draws no mesh for it.
 * @param {string} id classified element id
 * @param {{waende?: any[], decken?: any[]}} modell hull walls ({a, b, height, level, edge}) and hull slabs ({level, polygon, kehlbalkenlage}) of the plan model
 * @returns {Array<{schluessel: string, anteil: number}>}
 */
function netzeDesBauteils(id, modell) {
  /** @param {Array<{schluessel: string, gewicht: number}>} teile */
  const nachGewicht = (teile) => {
    const summe = teile.reduce((s, t) => s + t.gewicht, 0);
    return teile.map((t) => ({ schluessel: t.schluessel, anteil: summe > 0 ? t.gewicht / summe : 1 / teile.length }));
  };
  if (id === 'hull-wall') {
    // split by wall area: length of the footprint edge × height of the storey, m² (openings not deducted [ASSUMED]: the quantity
    // behind the amount is the wall area of the hull element, which does not deduct them either)
    return nachGewicht((modell.waende || []).map((w) => ({
      schluessel: `wallShell|${w.level}|${w.edge}`,
      gewicht: Math.hypot((w.b?.x ?? 0) - (w.a?.x ?? 0), (w.b?.z ?? 0) - (w.a?.z ?? 0)) * (Number(w.height) || 0),
    })));
  }
  if (id === 'hull-slab' || id === 'hull-floor') {
    // the base slab is the lowest slab of the model (createBuildingModel: level −1, or below the lowest basement); "hull-floor" is
    // that one, "hull-slab" all the others, split by their area, m²
    const decken = Array.isArray(modell.decken) ? modell.decken : [];
    const unten = decken.reduce((/** @type {number|null} */ m, s) => (m === null || Number(s.level) < m ? Number(s.level) : m), null);
    const teile = decken.filter((s) => (Number(s.level) === unten) === (id === 'hull-floor'));
    return nachGewicht(teile.map((s) => ({ schluessel: `slab|${s.level}|${s.kehlbalkenlage ? 'k' : ''}`, gewicht: polygonFlaeche(s.polygon) })));
  }
  for (const [muster, schluessel] of ID_REGELN) {
    const m = muster.exec(id);
    if (m) return [{ schluessel: schluessel(m), anteil: 1 }];
  }
  return [];
}

/**
 * Passes the amounts of the classified elements on to the mesh keys of the scene.
 * @param {Array<{id: string, betrag: number, anteile: Array<{position_id: string|null, oz: string, titel: string, kg: string|null, herkunft: string, betrag: number}>}>} bauteile
 *   elements with an amount (KostenVerteilung.bauteile), euros
 * @param {{waende?: any[], decken?: any[]}} [modell] hull walls and slabs of the plan model (model.walls, model.slabs)
 * @param {Map<string, number>|null} [flaechen] area per classified element id, m² (classifiedElements: mengen.area) — for "per m²";
 *   it is passed on to the mesh keys with the same shares as the amount
 * @returns {{netze: Map<string, NetzKosten>, ohne_netz: Array<{id: string, betrag: number, kg: string|null}>, summe: {netze: number, ohne_netz: number}}}
 *   netze: per mesh key; ohne_netz: elements the studio draws no mesh for (their amount stays with them); sums in euros, cents,
 *   netze + ohne_netz = Σ of the elements' amounts
 */
export function kostenAufNetze(bauteile, modell = {}, flaechen = null) {
  /** @type {Map<string, {schluessel: string, betrag: number, flaeche: number, bauteil_ids: string[], anteile: Map<string, any>}>} */
  const roh = new Map();
  /** @type {Array<{id: string, betrag: number, kg: string|null}>} */
  const ohne = [];
  let gesamt = 0, aufNetzen = 0;
  for (const b of Array.isArray(bauteile) ? bauteile : []) {
    if (!b || !Number.isFinite(b.betrag)) continue;
    gesamt += b.betrag;
    const ziele = netzeDesBauteils(String(b.id), modell);
    if (!ziele.length) { ohne.push({ id: String(b.id), betrag: r2(b.betrag), kg: b.anteile?.[0]?.kg ?? null }); continue; }
    aufNetzen += b.betrag;
    for (const z of ziele) {
      if (z.anteil === 0) continue;
      const n = roh.get(z.schluessel) || { schluessel: z.schluessel, betrag: 0, flaeche: 0, bauteil_ids: [], anteile: new Map() };
      n.betrag += b.betrag * z.anteil;
      const f = Number(flaechen?.get(String(b.id)));
      if (Number.isFinite(f) && f > 0) n.flaeche += f * z.anteil;
      if (!n.bauteil_ids.includes(String(b.id))) n.bauteil_ids.push(String(b.id));
      for (const a of b.anteile || []) {
        // one row per position on a mesh, also when several elements of the mesh carry the same position (rule windows of an edge)
        const k = `${a.position_id ?? ''}|${a.oz}|${a.herkunft}`;
        const alt = n.anteile.get(k) || { position_id: a.position_id, oz: a.oz, titel: a.titel, kg: a.kg, herkunft: a.herkunft, betrag: 0 };
        alt.betrag += a.betrag * z.anteil;
        n.anteile.set(k, alt);
      }
      roh.set(z.schluessel, n);
    }
  }
  /** @type {Map<string, NetzKosten>} */
  const netze = new Map();
  for (const n of roh.values()) {
    const anteile = [...n.anteile.values()].map((a) => ({ ...a, betrag: r2(a.betrag) })).sort((a, b) => b.betrag - a.betrag);
    netze.set(n.schluessel, { schluessel: n.schluessel, betrag: r2(n.betrag), flaeche: r2(n.flaeche), je_m2: n.flaeche > 0 ? r2(n.betrag / n.flaeche) : null, kg: anteile[0]?.kg ?? null, bauteil_ids: n.bauteil_ids, anteile });
  }
  const summeNetze = r2(aufNetzen);
  return { netze, ohne_netz: ohne.sort((a, b) => b.betrag - a.betrag), summe: { netze: summeNetze, ohne_netz: r2(r2(gesamt) - summeNetze) } };
}

/**
 * Mesh keys with an amount that no mesh of the scene showed (hidden layer, element not built in this view): the lens adds them to
 * "im Modell nicht gezeichnet", so the legend's sums stay those of the estimate whatever is visible.
 * @param {Map<string, NetzKosten>} netze @param {Iterable<string>} gesehen keys found on meshes
 * @returns {{schluessel: string[], betrag: number}} betrag euros, cents
 */
export function nichtGezeichnet(netze, gesehen) {
  const da = new Set(gesehen);
  const fehlen = [...netze.values()].filter((n) => !da.has(n.schluessel));
  return { schluessel: fehlen.map((n) => n.schluessel), betrag: r2(fehlen.reduce((s, n) => s + n.betrag, 0)) };
}

/**
 * Mesh key of the studio's selection entry — the element whose amount the inspector shows.
 * @param {any} sel selection entry of the studio ({type, index, scope?, kind?, level?, edge?})
 * @returns {string|null} null = nothing selected, or a kind that never carries an amount
 */
export function netzSchluesselAusAuswahl(sel) {
  if (!sel) return null;
  if (sel.type === 'hullwall') return `wallShell|${sel.level ?? 0}|${sel.edge ?? 0}`;
  if (sel.type === 'autowin') return sel.kind === 'door' ? 'auto-door' : `auto|${sel.level ?? 0}|${sel.edge ?? 0}`;
  if (sel.index === undefined || sel.index === null) return null;
  if (sel.type === 'opening') return sel.scope === 'env' ? `env|${sel.index}` : `custom|${sel.index}`;
  if (sel.type === 'slab') return `cslab|${sel.index}`;
  if (sel.type === 'roof') return `croof|${sel.index}`;
  if (['wall', 'column', 'zone', 'stair', 'gaube', 'vordach'].includes(sel.type)) return `${sel.type}|${sel.index}`;
  return null;
}
