// 115-13 part 2 (D-115-48 "Aussehen"): railing and handrail of every stair type — the optional fields of the stair record, their rule
// checks and the railing lines (plan polylines with the height of the nosing line at each point) that the 3D view, the plan symbol, the
// section and the IFC export (IfcRailing) draw. Pure mathematics, no three.js, no React, and no import of the stair modules (treppe.js,
// treppeU.js and treppeW.js import this file): the result of each type is read by its shape (`art`).
//
// Record fields (optional, all stair types; absent = no railing drawn and nothing checked — every stair stored before stays as it was):
//   gelaender?: "links" | "rechts" | "beide" | "keins"  side(s) seen by a person walking UP the stair; for the turning types "links" is the
//              eye / inner side of a left-turning stair (treppeU.js / treppeW.js handedness); "keins" = deliberately none (warned)
//   gelaender_hoehe_m?: number   height of the handrail plumb above the nosing line (landing: above its floor), m (default 0.90)
//   gelaender_fuellung?: "staebe" | "glas" | "keine"   infill: vertical bars, glass, none (handrail only)
//
// Rules — every deviation is a WARNING, never a block (D-EFH-08: the planner carries the liability and may plan an exception):
//  - a stair needs a handrail: DIN 18065 §6.8 "Handläufe" / BayBO Art. 32 Abs. 6 ("Treppen müssen einen festen und griffsicheren Handlauf
//    haben") [ASSUMED clause numbers, BayBO as in force 2026 — way to a sourced value: the current BayBO text and DIN 18065:2020-08]
//  - free sides need a guard of at least 0.90 m: DIN 18065 Tab. 1 (Geländerhöhe, fall height up to 12 m) / BayBO Art. 36 Abs. 4
//    (Umwehrungen 0.90 m, 1.10 m above a fall height of 12 m) [ASSUMED values; a single-family house stair stays far below 12 m]
//  - a handrail higher than 1.15 m is outside DIN 18065 (handrail height 0.80…1.15 m) [ASSUMED range]
//  - no infill leaves openings wider than 12 cm: DIN 18065 §6.9 (where children are to be expected — in a dwelling assumed) [ASSUMED]
//
// In:  stair record, result of its type. Out: gelaenderWarnungen, gelaenderLinien, constants.

import { r3, TOLERANZ_M } from "./treppeRegeln.js";

/** Default handrail height above the nosing line, m. [ASSUMED] 0.90 m (DIN 18065 Tab. 1 / BayBO Art. 36). */
export const GELAENDER_HOEHE_M = 0.90;
/** Least guard height, m. [ASSUMED] 0.90 m (see file head). */
export const GELAENDER_MIN_M = 0.90;
/** Highest handrail height, m. [ASSUMED] 1.15 m (DIN 18065 handrail range 0.80…1.15 m). */
export const HANDLAUF_MAX_M = 1.15;
/** Inset of the railing from the edge of the flight, m. [ASSUMED] 0.05 m — the posts sit on the flight edge; drawing choice. */
export const GELAENDER_EINZUG_M = 0.05;
/** Clear gap between two bars of the infill, m. [ASSUMED] 0.11 m — below the 12 cm of DIN 18065 §6.9 with a little reserve. */
export const STAB_LICHT_M = 0.11;
/** Bar size (square), m. [ASSUMED] 0.02 m — a usual steel bar; drawing choice. */
export const STAB_M = 0.02;

/** Allowed values of `gelaender` (stored as is — never rename). */
export const GELAENDER_SEITEN = Object.freeze(["links", "rechts", "beide", "keins"]);
/** Allowed values of `gelaender_fuellung`. */
export const GELAENDER_FUELLUNGEN = Object.freeze(["staebe", "glas", "keine"]);

/**
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {{x: number, z: number, h: number}} GelaenderPunkt  plan point (m) with the height of the nosing line / landing floor above the storey floor (m)
 * @typedef {{seite: "links"|"rechts", punkte: GelaenderPunkt[], hoehe_m: number, fuellung: "staebe"|"glas"|"keine"}} GelaenderLinie
 * @typedef {import("./treppeRegeln.js").TreppenWarnung} TreppenWarnung
 */

/**
 * Has the record railing data at all? (Absent = the stair was stored before 115-13 part 2 or the planner never chose — nothing drawn.)
 * @param {any} t
 * @returns {boolean}
 */
export function hatGelaenderAngabe(t) {
  return t?.gelaender != null && t.gelaender !== "";
}

/**
 * Handrail height of a record, m (the field, else GELAENDER_HOEHE_M).
 * @param {any} t
 * @returns {number}
 */
export function gelaenderHoehe(t) {
  const h = Number(t?.gelaender_hoehe_m);
  return Number.isFinite(h) && h > 0 ? h : GELAENDER_HOEHE_M;
}

/**
 * Infill of a record (the field, else "staebe").
 * @param {any} t
 * @returns {"staebe"|"glas"|"keine"}
 */
export function gelaenderFuellung(t) {
  return t?.gelaender_fuellung === "glas" || t?.gelaender_fuellung === "keine" ? t.gelaender_fuellung : "staebe";
}

/**
 * Rule checks of the railing (see file head). Nothing without railing data, so every stair stored before keeps its warnings.
 * `warn`, never `fail`: the values are [ASSUMED] placeholders of DIN 18065 / BayBO and the planner decides (D-EFH-08).
 * @param {any} t stair record
 * @returns {TreppenWarnung[]}
 */
export function gelaenderWarnungen(t) {
  if (!hatGelaenderAngabe(t)) return [];
  if (t.gelaender === "keins") return [{ code: "gelaender_fehlt", text: "Treppe ohne Handlauf und Geländer (DIN 18065, BayBO Art. 32)", wert: 0, grenze: GELAENDER_MIN_M }];
  /** @type {TreppenWarnung[]} */
  const out = [];
  const h = gelaenderHoehe(t);
  if (h < GELAENDER_MIN_M - TOLERANZ_M) out.push({ code: "gelaender_niedrig", text: "Geländer unter 0,90 m (DIN 18065, BayBO Art. 36)", wert: r3(h), grenze: GELAENDER_MIN_M });
  if (h > HANDLAUF_MAX_M + TOLERANZ_M) out.push({ code: "handlauf_hoch", text: "Handlauf über 1,15 m (DIN 18065)", wert: r3(h), grenze: HANDLAUF_MAX_M });
  if (gelaenderFuellung(t) === "keine") out.push({ code: "fuellung_offen", text: "Geländer ohne Füllung: Öffnungen über 12 cm (DIN 18065)", wert: 0, grenze: 0.12 });
  return out;
}

/**
 * Railing lines of a stair: for each side the record asks for, a polyline set in by GELAENDER_EINZUG_M from the flight edge, each point
 * with the height of the nosing line under it (the handrail runs gelaenderHoehe() above that). Straight flight: the two long edges from
 * the antritt (height s, the first nosing) to the austritt (height n · s = the floor above). Two-flight stair: the eye side = inner edge
 * of flight 1, the landing edge across the eye, inner edge of flight 2; the other side = outer edge of flight 1, the three outer landing
 * edges, outer edge of flight 2. Winder stair: the inner and outer edge through the ends of every riser (and the corners).
 * The inner side is the turn side (`wende`, default "links"); a straight flight has no turn: "links"/"rechts" are the walker's sides.
 * @param {any} t stair record
 * @param {any} erg result of its type (treppeBerechnen / treppeUBerechnen / treppeWBerechnen)
 * @returns {GelaenderLinie[]} empty without railing data or with "keins"
 */
export function gelaenderLinien(t, erg) {
  if (!hatGelaenderAngabe(t) || t.gelaender === "keins" || !GELAENDER_SEITEN.includes(t.gelaender) || !erg) return [];
  const seiten = /** @type {Array<"links"|"rechts">} */ (t.gelaender === "beide" ? ["links", "rechts"] : [t.gelaender]);
  const hoehe_m = gelaenderHoehe(t), fuellung = gelaenderFuellung(t);
  const e = GELAENDER_EINZUG_M, s = erg.s_m;
  /** @type {(seite: "links"|"rechts") => GelaenderPunkt[]} */
  let linie;
  if (erg.art === "podest_u" || erg.art === "gewendelt_viertel") {
    const innen = t?.wende === "rechts" ? "rechts" : "links";
    const b = erg.breite_m, hb = b / 2;
    const P = (/** @type {number} */ d, /** @type {number} */ q, /** @type {number} */ h) => ({ ...erg.punkt(d, q), h });
    if (erg.art === "podest_u") {
      const L1 = erg.laeufe[0].laenge_m, dE = L1 - erg.laeufe[1].laenge_m, h1 = erg.podest.hoehe_m, c2 = b + erg.auge_m, Pd = erg.podest_tiefe_m;
      const n2 = erg.laeufe[1].n;
      // nosing line of flight 2 above d: h1 + s at its first riser (d = L1), h1 + n2 · s at its austritt (d = dE)
      linie = (seite) => (seite === innen
        ? [P(0, hb - e, s), P(L1, hb - e, h1), P(L1 + e, hb - e, h1), P(L1 + e, c2 - hb + e, h1), P(L1, c2 - hb + e, h1 + s), P(dE, c2 - hb + e, h1 + n2 * s)]
        : [P(0, -hb + e, s), P(L1, -hb + e, h1), P(L1 + Pd - e, -hb + e, h1), P(L1 + Pd - e, c2 + hb - e, h1), P(L1, c2 + hb - e, h1 + s), P(dE, c2 + hb - e, h1 + n2 * s)]);
    } else {
      // winder: through the inner resp. outer end of every riser, pulled in by e towards the walking line; the corners set in diagonally
      const L1 = erg.lauf1_m, ecke = L1 + b;
      linie = (seite) => {
        const idx = seite === innen ? 0 : 1;
        /** @type {GelaenderPunkt[]} */
        const out = [];
        erg.stufen.forEach((/** @type {any} */ st, /** @type {number} */ k) => {
          const p = st.vorne[idx], q = st.vorne[1 - idx], l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
          const naechste = erg.stufen[k + 1];
          out.push({ x: r3(p.x + ((q.x - p.x) / l) * e), z: r3(p.z + ((q.z - p.z) / l) * e), h: st.hoehe_m });
          if (!naechste) return;
          // the corner between this riser and the next one on this edge, at the mean height of both nosings
          if (idx === 0 && st.innen_v_m < L1 - 1e-9 && naechste.innen_v_m > L1 + 1e-9) out.push(P(L1 + e, hb - e, (st.hoehe_m + naechste.hoehe_m) / 2));
          if (idx === 1 && st.aussen_w_m < ecke - 1e-9 && naechste.aussen_w_m > ecke + 1e-9) out.push(P(ecke - e, -hb + e, (st.hoehe_m + naechste.hoehe_m) / 2));
        });
        return out;
      };
    }
  } else {
    // straight flight (treppe.js): `quer` points to the walker's RIGHT in the top view (see 115-13-SUMMARY, "quer" note), so the left
    // edge is q = −b/2. Nosing line: s at the antritt, n · s at the austritt (d = (n − 1) · a).
    const b = Math.hypot(erg.umriss[3].x - erg.umriss[0].x, erg.umriss[3].z - erg.umriss[0].z);
    const o = erg.lauflinie[0], d = erg.richtung, q = erg.quer, L = erg.laufLaenge_m;
    const P = (/** @type {number} */ dd, /** @type {number} */ qq, /** @type {number} */ h) => ({ x: r3(o.x + d.x * dd + q.x * qq), z: r3(o.z + d.z * dd + q.z * qq), h });
    linie = (seite) => { const qq = seite === "links" ? -(b / 2 - e) : b / 2 - e; return [P(0, qq, s), P(L, qq, erg.n * s)]; };
  }
  return seiten.map((seite) => ({ seite, punkte: linie(seite), hoehe_m, fuellung }));
}

/**
 * Positions of the infill bars along a railing line: every STAB_LICHT_M + STAB_M along the plan length, first and last at the ends, each
 * with the nosing height interpolated there. For 3D (and counting). Empty for glass or no infill.
 * @param {GelaenderLinie} g
 * @returns {GelaenderPunkt[]}
 */
export function gelaenderStaebe(g) {
  if (g.fuellung !== "staebe" || g.punkte.length < 2) return [];
  const teilung = STAB_LICHT_M + STAB_M;
  /** @type {GelaenderPunkt[]} */
  const out = [];
  for (let i = 0; i < g.punkte.length - 1; i += 1) {
    const p = g.punkte[i], q = g.punkte[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z);
    const n = Math.max(1, Math.ceil(l / teilung - 1e-9));
    for (let k = 0; k < n; k += 1) { const f = k / n; out.push({ x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f, h: p.h + (q.h - p.h) * f }); }
  }
  out.push(g.punkte[g.punkte.length - 1]);
  return out;
}

/**
 * Plan length of the railing lines of a stair, m (quantities).
 * @param {GelaenderLinie[]} linien
 * @returns {number}
 */
export function gelaenderLaenge(linien) {
  let l = 0;
  for (const g of linien) for (let i = 0; i < g.punkte.length - 1; i += 1) l += Math.hypot(g.punkte[i + 1].x - g.punkte[i].x, g.punkte[i + 1].z - g.punkte[i].z);
  return l;
}
