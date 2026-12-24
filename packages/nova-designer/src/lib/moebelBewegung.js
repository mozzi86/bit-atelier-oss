// moebelBewegung.js — the office side of the movement areas per object (W-1118-11, work plan 3.2).
//
// The rule lives in ONE pure core module (@core/lib/bewegungsflaeche.js, shared with the client portal). This adapter feeds it
// from the office data: catalogue sizes (moebel.js), the door swings of the room (furniture door items via wohnMoebel.tuerAufschlag,
// workshop door components via bauteilTuerenFuerZone, model doors of drawn walls via @core plan/tuerSymbol.js — the same symbol the
// screen and the sheet draw) and the walls standing INSIDE a room (an installation wall in a bath). It turns the result into what
// the plan needs: rectangles for the furniture layer (MoebelSchicht `bewegungFuer`), collision ids (red) and warning rows with
// German text keys for t().
//
// Units: metres, furnishing frame (x = plan x, y = model z). Pure apart from the catalogue register of moebel.js.
// In:  items of a room, its zone, level and options. Out: rectangles, warnings, door and wall polygons, sheet primitives.

import { bewegungsflaecheBerechnen, bewegungsTeile, normFuer, raumKontext, QUELLEN } from "@core/lib/bewegungsflaeche.js";
import { tuerSymbol, tuerFelder } from "@core/lib/plan/tuerSymbol.js";
import { wandGeometrie } from "@core/lib/bauteil/referenz.js";
import { oeffnungsTyp, oeffnungMitte_m } from "@core/lib/bauteil/oeffnungen.js";
import { moebelById, moebelMasse } from "@designer/lib/moebel";
import { tuerAufschlag, bauteilTuerenFuerZone } from "@designer/lib/wohnMoebel";

/** @typedef {{x: number, y: number}} P */
/** @typedef {{id: string, typ: string, x: number, y: number, rot?: number}} Item furnishing item (moebel.js) */

/** Levels offered in the plan: standard (DIN 18022 / 18011 / ASR) and DIN 18040-2 B / R. */
export const BEWEGUNG_STUFEN_PLAN = /** @type {ReadonlyArray<"standard"|"B"|"R">} */ (Object.freeze(["standard", "B", "R"]));

/**
 * Warning texts (German keys, the plan passes them to t() and fills {{name}}, {{anderes}}, {{quelle}}). One text per art × grund.
 * Every row is a WARNING, never a block: the values are guide values of withdrawn / not introduced norms (see the core module).
 */
export const BEWEGUNG_TEXTE = Object.freeze({
  wand_flaeche: "Die Bewegungsfläche von {{name}} reicht in eine Wand oder aus dem Raum ({{quelle}}).",
  wand_koerper: "{{name}} steht in einer Wand oder ragt aus dem Raum.",
  wand_abstand: "{{name}} hält den seitlichen Wandabstand nicht ein ({{quelle}}).",
  tuer_flaeche: "Ein Türaufschlag schneidet die Bewegungsfläche von {{name}}.",
  tuer_koerper: "Ein Türaufschlag trifft {{name}}.",
  moebel_flaeche: "{{anderes}} steht in der Bewegungsfläche von {{name}} ({{quelle}}).",
  moebel_koerper: "{{name}} überlappt {{anderes}}.",
  moebel_abstand: "{{name}} hält den seitlichen Abstand zu {{anderes}} nicht ein ({{quelle}}).",
  flaeche_koerper: "{{name}} steht in der Bewegungsfläche von {{anderes}}.",
});

/**
 * The text of one warning row of bewegungsPruefung, translated: t(schluessel) with {{name}}, {{anderes}}, {{quelle}} filled.
 * @param {{schluessel: string, werte: Record<string, string>}} w
 * @param {(s: string) => string} t i18n
 * @returns {string}
 */
export function bewegungsText(w, t) {
  return t(w.schluessel).replace("{{name}}", w.werte.name).replace("{{anderes}}", w.werte.anderes).replace("{{quelle}}", w.werte.quelle ? t(w.werte.quelle) : "");
}

/**
 * A furnishing item with its catalogue size, as the core module takes it; null for unknown types, doors and junk.
 * @param {Item|null|undefined} item
 * @returns {{id: string, typ: string, b: number, t: number, x: number, y: number, rot: number, benutzerseite: boolean}|null}
 */
export function moebelMitMass(item) {
  const typ = moebelById(item?.typ);
  if (!typ || typ.tuer || !Number.isFinite(item?.x) || !Number.isFinite(item?.y)) return null;
  const mass = /** @type {{b: number, t: number}} */ (moebelMasse(item, typ)); // own b/t of the piece (Musterhaus item 9)
  return { id: String(item?.id ?? ""), typ: String(item?.typ), b: mass.b, t: mass.t, x: Number(item?.x), y: Number(item?.y), rot: Number(item?.rot) || 0, benutzerseite: !!typ.benutzerseite };
}

/**
 * Movement-area rectangles of one item for the furniture layer (MoebelSchicht `bewegungFuer`): {x, y, w, h} top-left + size in metres,
 * `seite` and `tiefe` (m, away from the body) as data attributes.
 * @param {Item} item
 * @param {"standard"|"B"|"R"} [stufe]
 * @param {import("@core/lib/bewegungsflaeche.js").RaumKontext|null} [kontext] room context (raumKontext of the item's room)
 * @returns {Array<{x: number, y: number, w: number, h: number, seite: string, tiefe: number}>}
 */
export function bewegungsRechtecke(item, stufe = "standard", kontext = null) {
  const m = moebelMitMass(item);
  if (!m) return [];
  return bewegungsTeile(m, stufe, kontext).map(({ seite, box }) => {
    const w = box.x1 - box.x0, h = box.y1 - box.y0;
    // depth away from the body: front/back parts reach along y at 0°/180° and along x at 90°/270°, side parts the other way
    const quer = (seite === "vorn" || seite === "hinten") === (m.rot === 90 || m.rot === 270);
    return { x: box.x0, y: box.y0, w, h, seite, tiefe: Math.round((quer ? w : h) * 1000) / 1000 };
  });
}

/** Arc points of a swing from the closed to the open leaf end about the hinge (9 points, shortest sense). */
function bogenVon(/** @type {P} */ s, /** @type {P} */ zu, /** @type {P} */ auf) {
  const r = Math.hypot(zu.x - s.x, zu.y - s.y);
  const a0 = Math.atan2(zu.y - s.y, zu.x - s.x), a1 = Math.atan2(auf.y - s.y, auf.x - s.x);
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Array.from({ length: 9 }, (_, i) => ({ x: s.x + Math.cos(a0 + (d * i) / 8) * r, y: s.y + Math.sin(a0 + (d * i) / 8) * r }));
}

/**
 * Door swings of drawn model doors on the walls of one storey (customWindows of kind "door" on customWalls), mapped to the plan
 * exactly like the sheet does it (vektorPlan.js symbol(): tuerSymbol in wall coordinates, centre on the wall body). Sliding doors
 * have no swing. Hull doors (envOpenings) are left out: they swing at the outer wall, rarely into a furnished area. [ASSUMED]
 * @param {{customWalls?: any[], customWindows?: any[], level: number}} e
 * @returns {Array<{id: string, flaeche: P[]}>}
 */
export function modellTuerFlaechen({ customWalls = [], customWindows = [], level }) {
  const waende = new Map((Array.isArray(customWalls) ? customWalls : []).filter((w) => (w?.level || 0) === level).map((w) => [w._idx, w]));
  /** @type {Array<{id: string, flaeche: P[]}>} */
  const aus = [];
  for (const o of Array.isArray(customWindows) ? customWindows : []) {
    if (o?.kind !== "door" || o?.typeId === "sliding") continue;
    const w = waende.get(o.wallIdx);
    if (!w?.a || !w?.b) continue;
    const g = wandGeometrie(w);
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
    const dx = (w.b.x - w.a.x) / len, dz = (w.b.z - w.a.z) / len, nx = -dz, nz = dx;
    const breite = oeffnungsTyp(o).w, mitte = oeffnungMitte_m(o.u, breite, len);
    const cx = w.a.x + dx * mitte + nx * g.versatz_m, cz = w.a.z + dz * mitte + nz * g.versatz_m;
    const P = (/** @type {number} */ u, /** @type {number} */ q) => ({ x: cx + dx * u + nx * q, y: cz + dz * u + nz * q });
    const sym = tuerSymbol({ breite_m: breite, dicke_m: g.dicke_m, ...tuerFelder(o), innenSeite: 1, fluegel: o?.typeId === "doubleLeaf" ? 2 : 1 });
    sym.fluegel.forEach((fl, i) => aus.push({ id: `tuer:cw:${o.wallIdx}:${o.u}:${i}`, flaeche: [P(fl.drehpunkt.u, fl.drehpunkt.q), ...fl.bogen.map((p) => P(p.u, p.q))] }));
  }
  return aus;
}

/**
 * The door swings that concern one room: furniture door items of the room (Blatt 07 doors), workshop door components swinging into it
 * and the model doors handed in (modellTuerFlaechen of its storey).
 * @param {{points: Array<{x: number, z: number}>}} zone
 * @param {ReadonlyArray<Item>} items
 * @param {{bauteilTueren?: any[], modellTueren?: Array<{id: string, flaeche: P[]}>}} [o]
 * @returns {Array<{id: string, flaeche: P[]}>}
 */
export function raumTueren(zone, items, { bauteilTueren = [], modellTueren = [] } = {}) {
  /** @type {Array<{id: string, flaeche: P[]}>} */
  const aus = [];
  for (const it of items || []) {
    const a = tuerAufschlag(/** @type {any} */ (it));
    if (a) aus.push({ id: String(it.id), flaeche: [a.scharnier, ...a.bogen] });
  }
  for (const a of bauteilTuerenFuerZone(zone, bauteilTueren)) aus.push({ id: a.guid || "tuer", flaeche: [a.scharnier, ...bogenVon(a.scharnier, a.geschlossen, a.offen)] });
  return [...aus, ...(modellTueren || [])];
}

/**
 * Drawn walls standing INSIDE a room (an installation wall, a partition stub): their outline as polygons. Walls along the room outline
 * are left out — the outline itself is the wall check, and a room drawn on the wall axes would otherwise collide with every wall.
 * Rule: the wall midpoint lies inside the room at least half its thickness + 0,05 m away from every outline edge. [ASSUMED]
 * @param {{points: Array<{x: number, z: number}>}} zone
 * @param {any[]} customWalls walls of the storey
 * @returns {Array<{id: string, polygon: P[]}>}
 */
export function innenWaende(zone, customWalls) {
  const pts = Array.isArray(zone?.points) ? zone.points : [];
  if (pts.length < 3) return [];
  const innen = (/** @type {number} */ x, /** @type {number} */ z) => {
    let ja = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const a = pts[i], b = pts[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) ja = !ja;
    }
    return ja;
  };
  const abstand = (/** @type {number} */ x, /** @type {number} */ z) => Math.min(...pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
    return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
  }));
  /** @type {Array<{id: string, polygon: P[]}>} */
  const aus = [];
  for (const w of Array.isArray(customWalls) ? customWalls : []) {
    if (!w?.a || !w?.b) continue;
    const g = wandGeometrie(w);
    const mx = (w.a.x + w.b.x) / 2, mz = (w.a.z + w.b.z) / 2;
    if (!innen(mx, mz) || abstand(mx, mz) < g.dicke_m / 2 + 0.05) continue;
    aus.push({ id: `cw:${w._idx}`, polygon: g.polygon.map((/** @type {{x: number, z: number}} */ p) => ({ x: p.x, y: p.z })) });
  }
  return aus;
}

/**
 * Movement-area check of one room: every item through the core module against the room outline, walls inside it, door swings and the
 * other items. Doors among the items are obstacles (their swing), not pieces with an own area. This is the ONE check of the office
 * (Musterhaus review 15.12.2026, item 8): the interior plan, the room cards and the ASR room sheet all list its rows.
 *
 * One pair = one row: "B stands in the area of A" is the same finding as "A's area holds B", so only the area owner's row is kept;
 * body overlaps and side distances are reported once per pair. Areas of two pieces may overlap (two shelf rows sharing one aisle are
 * fine as long as the aisle holds the area of one row) — the core module never reports that.
 * @param {ReadonlyArray<Item>} items furnishing of the room
 * @param {{points: Array<{x: number, z: number}>, name?: string, nutzung?: string}|null} zone the room (null = no outline check)
 * @param {{stufe?: "standard"|"B"|"R", tueren?: Array<{id: string, flaeche: P[]}>, waende?: Array<{id: string, polygon: P[]}>,
 *   kontext?: import("@core/lib/bewegungsflaeche.js").RaumKontext, vorgabe?: "wohnen"|"arbeit"}} [o] kontext: default raumKontext(zone, vorgabe);
 *   vorgabe: usage of rooms whose name says nothing (building type of the project), default dwelling
 * @returns {{kollisionIds: Set<string>, warnungen: Array<{status: "warn", itemId: string, itemIds: string[], schluessel: string, werte: Record<string, string>}>}}
 *   kollisionIds: pieces to draw red; warnungen: one row per finding (text = BEWEGUNG_TEXTE[schluessel] with werte)
 */
export function bewegungsPruefung(items, zone, { stufe = "standard", tueren = [], waende = [], vorgabe = "wohnen", kontext = raumKontext(zone, vorgabe) } = {}) {
  const stuecke = (items || []).map(moebelMitMass).filter((m) => m !== null);
  const raum = zone?.points?.length >= 3 ? { id: "raum", points: zone.points } : null;
  const name = (/** @type {string} */ id) => { const it = (items || []).find((x) => String(x?.id) === id); return moebelById(it?.typ)?.name || String(it?.typ || id); };
  /** @type {Set<string>} */
  const kollisionIds = new Set();
  /** @type {Array<{status: "warn", itemId: string, itemIds: string[], schluessel: string, werte: Record<string, string>}>} */
  const warnungen = [];
  /** @type {Set<string>} pairs already reported (body overlap, side distance) */
  const gemeldet = new Set();
  for (const m of /** @type {NonNullable<ReturnType<typeof moebelMitMass>>[]} */ (stuecke)) {
    const r = bewegungsflaecheBerechnen(m, raum, { stufe, tueren, waende, kontext, moebel: /** @type {any} */ (stuecke) });
    const quelle = r.stufe === "standard" ? r.quelle || "" : QUELLEN.din18040;
    for (const k of r.kollisionen) {
      // the mirror of the other piece's "moebel / flaeche" row (same pair, same area) — that row names the area and its norm
      if (k.art === "flaeche") continue;
      const andere = k.art === "moebel" ? [k.id] : [];
      if (andere.length) {
        const paar = `${k.grund}\u0000${[m.id, k.id].sort().join("\u0000")}`;
        if (gemeldet.has(paar)) continue;
        gemeldet.add(paar);
      }
      kollisionIds.add(m.id);
      andere.forEach((id) => kollisionIds.add(id));
      warnungen.push({ status: "warn", itemId: m.id, itemIds: [m.id, ...andere], schluessel: BEWEGUNG_TEXTE[/** @type {keyof typeof BEWEGUNG_TEXTE} */ (`${k.art}_${k.grund}`)] || BEWEGUNG_TEXTE.wand_koerper,
        werte: { name: name(m.id), anderes: andere.length ? name(andere[0]) : "", quelle } });
    }
  }
  return { kollisionIds, warnungen };
}

/**
 * Sheet primitives (vektorPlan planGrafik `moebel`) for the furniture of one storey: body outlines (layer "moebel") and movement
 * areas (layer "bewegungsflaeche"), metres in the model frame (x, z).
 * @param {ReadonlyArray<{id: string, typ: string, x: number, z: number, rot: number, level: number, def?: any, raum?: {name?: string, nutzung?: string}|null}>} moebel resolved
 *   furniture (exposeMoebel.moebelAufloesen: x/z in metres, def = type, raum = its room for the norm context)
 * @param {number} level storey
 * @param {"standard"|"B"|"R"} [stufe]
 * @param {"wohnen"|"arbeit"} [vorgabe] as in bewegungsPruefung, so the sheet draws the areas the interior plan checks
 * @returns {{koerper: Array<Array<{x: number, z: number}>>, flaechen: Array<Array<{x: number, z: number}>>}}
 */
export function blattMoebel(moebel, level, stufe = "standard", vorgabe = "wohnen") {
  /** @type {Array<Array<{x: number, z: number}>>} */
  const koerper = [];
  /** @type {Array<Array<{x: number, z: number}>>} */
  const flaechen = [];
  for (const it of moebel || []) {
    if ((Number(it?.level) || 0) !== level) continue;
    const def = it.def || moebelById(it.typ);
    const kontext = it.raum ? raumKontext(it.raum, vorgabe) : null;
    if (!def || def.tuer || normFuer({ typ: it.typ }, kontext)?.ohneBoden) continue;
    const m = { id: it.id, typ: it.typ, b: Number(def.b), t: Number(def.t), x: it.x, y: it.z, rot: it.rot, benutzerseite: !!def.benutzerseite };
    if (!(m.b > 0) || !(m.t > 0)) continue;
    const quer = m.rot === 90 || m.rot === 270, hw = (quer ? m.t : m.b) / 2, hh = (quer ? m.b : m.t) / 2;
    koerper.push([{ x: m.x - hw, z: m.y - hh }, { x: m.x + hw, z: m.y - hh }, { x: m.x + hw, z: m.y + hh }, { x: m.x - hw, z: m.y + hh }]);
    for (const { box } of bewegungsTeile(m, stufe, kontext)) flaechen.push([{ x: box.x0, z: box.y0 }, { x: box.x1, z: box.y0 }, { x: box.x1, z: box.y1 }, { x: box.x0, z: box.y1 }]);
  }
  return { koerper, flaechen };
}
