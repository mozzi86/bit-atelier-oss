// 115-13 part 2: the ONE call of the screen plan (BimPlan2D) and the PDF/DXF plan (vektorPlan.planGrafik) for a stair record of any type —
// straight flight (treppeSymbol.js), two-flight stair (treppeUSymbol.js), winder stair (treppeWSymbol.js) — plus its railing lines
// (bauteil/treppeGelaender.js) in the storey the stair starts on. The slab opening of the "oben" view is measured from the floor the
// stair stands on (treppeRegeln.treppenBezug, 124-39).
//
// In:  stair record, built model, storey of the plan, storey table. Out: {umriss, teile: SymbolTeil[], ergebnis} or null.

import { treppeBerechnen, treppenLoch, treppeKoerper } from "../bauteil/treppe.js";
import { istUTreppe, treppeUBerechnen, treppeULoch, treppeUKoerper } from "../bauteil/treppeU.js";
import { istWTreppe, treppeWBerechnen, treppeWLoch, treppeWKoerper } from "../bauteil/treppeW.js";
import { treppenBezug } from "../bauteil/treppeRegeln.js";
import { gelaenderLinien } from "../bauteil/treppeGelaender.js";
import { geschosshoehe } from "../bauteil/hoehen.js";
import { treppeSymbol } from "./treppeSymbol.js";
import { treppeUSymbol } from "./treppeUSymbol.js";
import { treppeWSymbol } from "./treppeWSymbol.js";

/**
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {import("./treppeSymbol.js").SymbolTeil} SymbolTeil
 */

/**
 * The result of a stair record of any type (the matching Berechnen of its module).
 * @param {any} t stair record
 * @param {number} hoehe_m storey height, m
 * @returns {any} TreppenErgebnis | TreppeUErgebnis | TreppeWErgebnis
 */
export function treppeErgebnis(t, hoehe_m) {
  return istUTreppe(t) ? treppeUBerechnen(t, hoehe_m) : istWTreppe(t) ? treppeWBerechnen(t, hoehe_m) : treppeBerechnen(t, hoehe_m);
}

/**
 * The slab opening of a stair record of any type, or null.
 * @param {any} t
 * @param {any} erg treppeErgebnis
 * @param {number} uk_m slab underside above the floor the stair stands on, m
 * @returns {any|null}
 */
export function treppeLochFuer(t, erg, uk_m) {
  return istUTreppe(t) ? treppeULoch(t, erg, uk_m) : istWTreppe(t) ? treppeWLoch(t, erg, uk_m) : treppenLoch(t, erg, uk_m);
}

/**
 * The bodies of a stair of any type as vertical prisms over plan rings (heights in m above the floor the stair stands on): the two-flight
 * and the winder stair have them as such (treppeUKoerper / treppeWKoerper), the straight flight's boxes (treppeKoerper: distance along
 * the flight) are turned into rings with its direction vectors. For the section and every consumer that wants one body form.
 * @param {any} t stair record
 * @param {any} erg treppeErgebnis
 * `vorne` = ring edges that are risers (straight flight: edge 3, at the start distance d0 of each box).
 * @returns {Array<{teil: string, ring: PktXZ[], unten_m: number, oben_m: number, vorne?: number[], unten_ring_m?: number[]}>}
 */
export function treppePrismen(t, erg) {
  if (istUTreppe(t)) return treppeUKoerper(erg);
  if (istWTreppe(t)) return treppeWKoerper(erg);
  const o = erg.lauflinie[0], d = erg.richtung, q = erg.quer;
  const hb = Math.max(0.1, Number(t?.breite_m) || 1) / 2;
  const at = (/** @type {number} */ s, /** @type {number} */ qq) => ({ x: o.x + d.x * s + q.x * qq, z: o.z + d.z * s + q.z * qq });
  return treppeKoerper(erg).map((k) => ({ teil: "lauf1", ring: [at(k.d0_m, -hb), at(k.d1_m, -hb), at(k.d1_m, hb), at(k.d0_m, hb)], unten_m: k.unten_m, oben_m: k.oben_m, vorne: [3] }));
}

/**
 * Railing lines as plan primitives: a fine line along each railing (view of the handrail from above). Drawn in the storey the stair
 * starts on only — in the storey above the stair is seen through the opening and its railing would cross the "ab" view.
 * @param {ReturnType<typeof gelaenderLinien>} linien
 * @returns {SymbolTeil[]}
 */
export function gelaenderSymbol(linien) {
  /** @type {SymbolTeil[]} */
  const out = [];
  for (const g of linien) for (let i = 0; i < g.punkte.length - 1; i += 1) {
    out.push({ art: "linie", pts: [{ x: g.punkte[i].x, z: g.punkte[i].z }, { x: g.punkte[i + 1].x, z: g.punkte[i + 1].z }], strich: "voll", gewicht: "duenn" });
  }
  return out;
}

/**
 * Outline and symbol of a stair record for the plan of storey `level`: its own storey shows the "unten" view (plus the railing), the
 * storey above the "oben" view with the slab opening; other storeys nothing.
 * @param {any} t stair record
 * @param {any} model built model (for the slabs)
 * @param {number} level storey of the plan
 * @param {import("../bauteil/hoehen.js").Geschosse} [gs]
 * @returns {{umriss: PktXZ[], teile: SymbolTeil[], ergebnis: any}|null}
 */
export function treppePlan(t, model, level, gs) {
  if (!t?.start) return null;
  const lvl = Math.round(Number(t.level) || 0);
  if (lvl !== level && lvl !== level - 1) return null;
  const erg = treppeErgebnis(t, geschosshoehe(lvl, gs));
  const symbol = istUTreppe(t) ? treppeUSymbol : istWTreppe(t) ? treppeWSymbol : treppeSymbol;
  if (lvl === level) return { umriss: erg.umriss, teile: [...symbol(erg, { ansicht: "unten" }), ...gelaenderSymbol(gelaenderLinien(t, erg))], ergebnis: erg };
  const uk = treppenBezug(model, lvl, gs).uk_m;
  const loch = uk != null ? treppeLochFuer(t, erg, uk) : null;
  return { umriss: erg.umriss, teile: symbol(erg, { ansicht: "oben", loch: loch?.points || null }), ergebnis: erg };
}
