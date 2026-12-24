// 115-13 part 2 (D-115-48 "Aussehen"): railing and handrail of every stair type — the optional fields of the stair record, their rule
// checks and the railing lines (plan polylines with the height of the nosing line at each point) that the 3D view, the plan symbol, the
// section and the IFC export (IfcRailing) draw. Pure mathematics, no three.js, no React, and no import of the stair modules (treppe.js,
// treppeU.js and treppeW.js import this file): the result of each type is read by its shape (`art`).
//
// Record fields (optional, all stair types; absent = no railing drawn and nothing checked — every stair stored before stays as it was):
//   gelaender?: "links" | "rechts" | "beide" | "keins"  side(s) seen by a person walking UP the stair; for the turning types "links" is the
//              eye / inner side of a left-turning stair (treppeU.js / treppeW.js handedness); "keins" = deliberately none (warned)
//   gelaender_hoehe_m?: number   height of the handrail plumb above the nosing line (landing: above its floor), m (default 0.90)
//   gelaender_fuellung?: "staebe" | "glas" | "keine" | "flachstahl"   infill: vertical bars, glass, none (handrail only), slender flat
//              steel bars with a round handrail tube (more slender than the square bars)
//              "rundstab" = round stainless steel bars with round stainless posts (Musterhaus 06.12.2026 evening)
//   handlauf_wand?: "links" | "rechts" | "beide" | "keins"   side(s) with a handrail fixed to the wall on brackets (no posts, no infill),
//              same side convention as `gelaender`; a side may carry both (railing in the eye, wall handrail outside) — Musterhaus 06.12.2026
//   gelaender_befestigung?: "aufgesetzt" | "seitlich"   how the railing is fixed (absent = "aufgesetzt", as before): "aufgesetzt" = posts and
//              infill stand on the treads, set in GELAENDER_EINZUG_M from the flight edge; "seitlich" (keeps the
//              full tread width free) = flat steel posts beside the concrete flight, each fixed to its side face with one plate, the
//              railing plane SEITLICH_ABSTAND_M outside the flight edge (in the eye), posts evenly spaced at most PFOSTEN_ABSTAND_MAX_M
//              apart with as few as possible (gelaenderPfosten), the infill hanging down beside the flight on a lower rail
//   handlauf_material?: "stahl" | "edelstahl" | "holz"   look of the handrails (railing and wall handrail), default "stahl"
//              ("edelstahl" with a "rundstab" railing); the
//              brackets stay metal (stainless with "holz")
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
/** Flat steel bar of the slender infill ("flachstahl"), thickness × depth, m. [ASSUMED] 10 × 40 mm — a usual flat bar; drawing choice. */
export const FLACHSTAHL_M = Object.freeze({ dicke: 0.01, tiefe: 0.04 });
/** Outer diameter of a round handrail tube, m. [ASSUMED] 42 mm — DIN 18065 asks for a graspable handrail; usual tube size. */
export const HANDLAUF_ROHR_M = 0.042;
/** Clear distance between a wall handrail and the wall, m. [ASSUMED] 0.05 m (DIN 18065 asks for ≥ 5 cm clearance to grip). */
export const HANDLAUF_WANDABSTAND_M = 0.05;
/** Greatest spacing of the brackets of a wall handrail, m. [ASSUMED] 1.00 m — usual for a steel or wood handrail. */
export const HALTER_ABSTAND_M = 1.0;
/** Diameter of a round stainless infill bar ("rundstab"), m. [ASSUMED] 12 mm — a usual stainless bar; drawing choice. */
export const RUNDSTAB_M = 0.012;
/** Diameter of a round stainless post of the "rundstab" railing, m. [ASSUMED] 42.4 mm — usual stainless tube; drawing choice. */
export const RUNDPFOSTEN_M = 0.0424;

/** Greatest distance between two posts of a side-mounted railing, m — about 1 m apart, at most 1.20 m (office value, assumption). As few posts as
 *  possible: per segment ⌈length / 1.20⌉ equal fields (gelaenderPfosten). [ASSUMED] holds for the usual 0.90 m railing; the structural
 *  engineer confirms post and plate for the horizontal load of DIN EN 1991-1-1/NA (0.5 kN/m in dwellings). */
export const PFOSTEN_ABSTAND_MAX_M = 1.2;
/** A segment shorter than twice this is a short piece (the crossing of an eye): its post stands in its middle instead of at both ends;
 *  m. [ASSUMED] 0.30 m (gelaenderPfosten). */
export const PFOSTEN_MIN_ABSTAND_M = 0.3;
/** Flat steel post of a side-mounted railing, thickness × depth (depth across the railing plane), m. [ASSUMED] 12 × 50 mm → structural engineer. */
export const PFOSTEN_FLACHSTAHL_M = Object.freeze({ dicke: 0.012, tiefe: 0.05 });
/** Railing plane of a side-mounted railing outside the flight edge, m: plate 12 mm + half the post depth + a few mm. [ASSUMED] 0.04 m. */
export const SEITLICH_ABSTAND_M = 0.04;
/** Plate of a side-mounted post on the side face of the flight (along the railing × height × thickness), m; its centre
 *  PLATTE_MITTE_UNTER_M below the nosing line. [ASSUMED] 100 × 160 × 12 mm with two anchors → structural engineer / fabricator. */
export const PFOSTEN_PLATTE_M = Object.freeze({ breite: 0.1, hoehe: 0.16, dicke: 0.012 });
/** Centre of the plate below the nosing line, m. [ASSUMED] 0.12 m — the plate sits on the side face of the flight slab under the edge. */
export const PLATTE_MITTE_UNTER_M = 0.12;
/** How far the infill of a side-mounted railing reaches below the nosing line (lower rail there), m. [ASSUMED] 0.06 m — closes the
 *  triangle gap at the stair edge (DIN 18065 §6.9: no opening over 12 cm). */
export const SEITLICH_UNTERGURT_M = 0.06;

/** Allowed values of `gelaender_befestigung` (stored as is — never rename). */
export const GELAENDER_BEFESTIGUNGEN = Object.freeze(["aufgesetzt", "seitlich"]);

/** Allowed values of `gelaender` (stored as is — never rename). */
export const GELAENDER_SEITEN = Object.freeze(["links", "rechts", "beide", "keins"]);
/** Allowed values of `gelaender_fuellung`. */
export const GELAENDER_FUELLUNGEN = Object.freeze(["staebe", "glas", "keine", "flachstahl", "rundstab"]);
/** Allowed values of `handlauf_material`. */
export const HANDLAUF_MATERIALIEN = Object.freeze(["stahl", "edelstahl", "holz"]);

/**
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {{x: number, z: number, h: number}} GelaenderPunkt  plan point (m) with the height of the nosing line / landing floor above the storey floor (m)
 * @typedef {{seite: "links"|"rechts", punkte: GelaenderPunkt[], hoehe_m: number, fuellung: "staebe"|"glas"|"keine"|"flachstahl"|"rundstab",
 *   befestigung: "aufgesetzt"|"seitlich"}} GelaenderLinie
 * @typedef {{x: number, z: number, h: number, nx: number, nz: number}} PfostenPunkt  post on the railing line; (nx, nz) = unit plan direction
 *   from the post towards the flight (where its plate sits), m
 * @typedef {{x: number, z: number, h: number, nx: number, nz: number}} HalterPunkt  bracket foot on the handrail line; (nx, nz) = unit plan direction towards the wall
 * @typedef {{seite: "links"|"rechts", punkte: GelaenderPunkt[], hoehe_m: number, halter: HalterPunkt[]}} WandHandlauf  punkte = handrail axis in plan (h = nosing height under it)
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
 * @returns {"staebe"|"glas"|"keine"|"flachstahl"|"rundstab"}
 */
export function gelaenderFuellung(t) {
  return GELAENDER_FUELLUNGEN.includes(t?.gelaender_fuellung) ? t.gelaender_fuellung : "staebe";
}

/**
 * How the railing of a record is fixed (the field, else "aufgesetzt" — every stair stored before stays as it was).
 * @param {any} t
 * @returns {"aufgesetzt"|"seitlich"}
 */
export function gelaenderBefestigung(t) {
  return t?.gelaender_befestigung === "seitlich" ? "seitlich" : "aufgesetzt";
}

/**
 * Handrail look of a record (the field, else "stahl"): applies to the handrail of the railing and to the wall handrail.
 * Without the field a "rundstab" railing gets "edelstahl" — its bars and posts are stainless, a dark steel handrail on top looked
 * wrong (review 06.12.2026, finding 1).
 * @param {any} t
 * @returns {"stahl"|"edelstahl"|"holz"}
 */
export function handlaufMaterial(t) {
  if (HANDLAUF_MATERIALIEN.includes(t?.handlauf_material)) return t.handlauf_material;
  return gelaenderFuellung(t) === "rundstab" ? "edelstahl" : "stahl";
}

/**
 * Rule checks of the railing (see file head). Nothing without railing data, so every stair stored before keeps its warnings.
 * `warn`, never `fail`: the values are [ASSUMED] placeholders of DIN 18065 / BayBO and the planner decides (D-EFH-08).
 * @param {any} t stair record
 * @returns {TreppenWarnung[]}
 */
export function gelaenderWarnungen(t) {
  // A wall handrail (`handlauf_wand`) is a handrail too: it answers the handrail rule and its height is checked against the handrail
  // maximum. The guard rules (0.90 m, infill) stay the railing's. Review 06.12.2026: before, "keins" + wall handrail warned
  // "ohne Handlauf", and a wall handrail without railing data was not checked at all.
  const wand = hatWandHandlauf(t), gelaender = hatGelaenderAngabe(t) && t.gelaender !== "keins";
  if (!hatGelaenderAngabe(t) && !wand) return [];
  if (!gelaender && !wand) return [{ code: "gelaender_fehlt", text: "Treppe ohne Handlauf und Geländer (DIN 18065, BayBO Art. 32)", wert: 0, grenze: GELAENDER_MIN_M }];
  /** @type {TreppenWarnung[]} */
  const out = [];
  const h = gelaenderHoehe(t);
  if (gelaender && h < GELAENDER_MIN_M - TOLERANZ_M) out.push({ code: "gelaender_niedrig", text: "Geländer unter 0,90 m (DIN 18065, BayBO Art. 36)", wert: r3(h), grenze: GELAENDER_MIN_M });
  if (h > HANDLAUF_MAX_M + TOLERANZ_M) out.push({ code: "handlauf_hoch", text: "Handlauf über 1,15 m (DIN 18065)", wert: r3(h), grenze: HANDLAUF_MAX_M });
  if (gelaender && gelaenderFuellung(t) === "keine") out.push({ code: "fuellung_offen", text: "Geländer ohne Füllung: Öffnungen über 12 cm (DIN 18065)", wert: 0, grenze: 0.12 });
  return out;
}

/**
 * Does the record ask for a wall handrail on at least one side (`handlauf_wand` set and not "keins")?
 * @param {any} t
 * @returns {boolean}
 */
export function hatWandHandlauf(t) {
  return GELAENDER_SEITEN.includes(t?.handlauf_wand) && t.handlauf_wand !== "keins";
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
  const hoehe_m = gelaenderHoehe(t), fuellung = gelaenderFuellung(t), befestigung = gelaenderBefestigung(t);
  // side-mounted: the railing plane lies OUTSIDE the flight edge (negative inset), on the treads it is set in
  const linie = randLinie(t, erg, befestigung === "seitlich" ? -SEITLICH_ABSTAND_M : GELAENDER_EINZUG_M);
  return seiten.map((seite) => ({ seite, punkte: linie(seite), hoehe_m, fuellung, befestigung }));
}

/**
 * The edge polyline of each side of a stair (see gelaenderLinien), set in by `e` (negative = outside the edge, a side-mounted railing),
 * with the nosing height at each point.
 * @param {any} t stair record
 * @param {any} erg result of its type
 * @param {number} [e] inset from the flight edge, m (default GELAENDER_EINZUG_M)
 * @returns {(seite: "links"|"rechts") => GelaenderPunkt[]}
 */
function randLinie(t, erg, e = GELAENDER_EINZUG_M) {
  const s = erg.s_m;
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
      // outside the edge (e < 0) the eye side crosses the eye BEFORE the landing (d = L1 + e < L1): flight 1 ends there at its nosing height
      const hE = s + ((h1 - s) * (L1 + e)) / (L1 || 1);
      linie = (seite) => (seite === innen
        ? (e < 0
          ? [P(0, hb - e, s), P(L1 + e, hb - e, hE), P(L1 + e, c2 - hb + e, hE), P(L1, c2 - hb + e, h1 + s), P(dE, c2 - hb + e, h1 + n2 * s)]
          : [P(0, hb - e, s), P(L1, hb - e, h1), P(L1 + e, hb - e, h1), P(L1 + e, c2 - hb + e, h1), P(L1, c2 - hb + e, h1 + s), P(dE, c2 - hb + e, h1 + n2 * s)])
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
  return linie;
}

/**
 * Plan rings of the stair body (flights and landing; a straight or winder stair its outline), m — to tell on which side of a railing the
 * flight lies (the plate of a side-mounted post).
 * @param {any} erg result of its type
 * @returns {PktXZ[][]}
 */
function koerperRinge(erg) {
  if (erg?.art === "podest_u") return [...(erg.laeufe || []).map((/** @type {any} */ l) => l.umriss), erg.podest?.umriss].filter((r) => Array.isArray(r) && r.length >= 3);
  return Array.isArray(erg?.umriss) && erg.umriss.length >= 3 ? [erg.umriss] : [];
}

/** @param {PktXZ} p @param {PktXZ[]} R @returns {boolean} point in polygon (x-z) */
function imRing(p, R) {
  let drin = false;
  for (let i = 0, j = R.length - 1; i < R.length; j = i, i += 1) {
    const a = R[i], b = R[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) drin = !drin;
  }
  return drin;
}

/**
 * Posts of a railing line: as few as the greatest spacing allows, and one post in the middle of a narrow eye (crossing shorter
 * than 0.60 m). Fixed posts first: at the start, at the end, at every corner between two long segments, and ONE post in
 * the middle of every chain of short segments (shorter than 2 × PFOSTEN_MIN_ABSTAND_M — the piece that crosses the eye in front of the
 * landing: its post stands in the middle of the eye with the plate on the landing edge, never two corner posts 22 cm apart). Between
 * two fixed posts, measured along the line, ⌈length / PFOSTEN_ABSTAND_MAX_M⌉ equal fields — as few posts as possible, never a field
 * over 1.20 m. Each post carries the plan direction towards the body (its plate side): the normal of the segment it stands on, turned to
 * the side where the stair body lies (flight or landing ring). The same distribution serves both fixings.
 * @param {GelaenderLinie} g railing line (gelaenderLinien)
 * @param {any} erg result of the stair type (for the body side)
 * @returns {PfostenPunkt[]}
 */
export function gelaenderPfosten(g, erg) {
  const pk = (Array.isArray(g?.punkte) ? g.punkte : []).filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.z - a[i - 1].z) > 1e-6);
  if (pk.length < 2) return [];
  const ringe = koerperRinge(erg);
  const seg = pk.slice(0, -1).map((p, i) => {
    const q = pk[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z);
    // plan normal turned towards the body: the side whose point a few cm off the middle lies in a body ring
    let nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, d = SEITLICH_ABSTAND_M + 0.05;
    const plus = ringe.some((R) => imRing({ x: mx + nx * d, z: mz + nz * d }, R)), minus = ringe.some((R) => imRing({ x: mx - nx * d, z: mz - nz * d }, R));
    if (!plus && minus) { nx = -nx; nz = -nz; }
    return { p, q, l, nx, nz };
  });
  const ab = [0]; // arc length at each vertex, m
  for (const sg of seg) ab.push(ab[ab.length - 1] + sg.l);
  const gesamt = ab[ab.length - 1];
  /** point and plate direction at arc length t (m); on a vertex the segment that starts there (the last one at the end) */
  const bei = (/** @type {number} */ t) => {
    let i = seg.findIndex((sg, k) => t < ab[k + 1] - 1e-9);
    if (i < 0) i = seg.length - 1;
    const sg = seg[i], f = sg.l > 0 ? Math.min(1, Math.max(0, (t - ab[i]) / sg.l)) : 0;
    return { x: sg.p.x + (sg.q.x - sg.p.x) * f, z: sg.p.z + (sg.q.z - sg.p.z) * f, h: sg.p.h + (sg.q.h - sg.p.h) * f, nx: sg.nx, nz: sg.nz };
  };
  // fixed posts (arc lengths): start, end, corners between long segments, the middle of each chain of short segments
  const kurz = seg.map((sg) => sg.l < 2 * PFOSTEN_MIN_ABSTAND_M);
  /** @type {number[]} */
  const fest = [0];
  for (let i = 0; i < seg.length; i += 1) {
    if (kurz[i] && i > 0 && i < seg.length - 1) {
      let j = i;
      while (j + 1 < seg.length - 1 && kurz[j + 1]) j += 1;
      // the middle of the longest piece of the chain (the eye crossing itself, not the few cm that meet the next flight)
      let lang = i;
      for (let m = i + 1; m <= j; m += 1) if (seg[m].l > seg[lang].l) lang = m;
      fest.push(ab[lang] + seg[lang].l / 2);
      i = j;
      continue;
    }
    if (i + 1 < seg.length && !kurz[i] && !kurz[i + 1]) fest.push(ab[i + 1]); // a corner between two long segments
  }
  fest.push(gesamt);
  /** @type {PfostenPunkt[]} */
  const out = [];
  const setze = (/** @type {number} */ t) => {
    const p = bei(t), letzter = out[out.length - 1];
    if (letzter && Math.hypot(letzter.x - p.x, letzter.z - p.z) < 1e-6) return;
    out.push({ x: r3(p.x), z: r3(p.z), h: r3(p.h), nx: r3(p.nx) + 0, nz: r3(p.nz) + 0 }); // + 0: no negative zero
  };
  for (let k = 0; k < fest.length - 1; k += 1) {
    const t0 = fest[k], t1 = fest[k + 1], n = Math.max(1, Math.ceil((t1 - t0) / PFOSTEN_ABSTAND_MAX_M - 1e-9));
    for (let m = 0; m < n; m += 1) setze(t0 + ((t1 - t0) * m) / n);
  }
  setze(gesamt);
  return out;
}

/** Below this distance (m) the other edge is taken as lying in line with a segment; the points are rounded to mm. */
const SEITE_TOLERANZ_M = 0.005;

/**
 * Handrails fixed to the wall (`handlauf_wand`, see file head): for each side asked for, the handrail axis follows the flight edge of
 * that side (randLinie), its brackets stand every ≤ HALTER_ABSTAND_M (at both ends and at every corner) and point away from the flight
 * — away from the nearest point of the OTHER edge line, so the outer side points to the outer wall and the inner side of a two-flight
 * or winder stair to the middle wall at the eye (Musterhaus 22.12.2026: the old rule turned away from the centre of all edge points, which
 * lies in the eye of a U stair, so the inner brackets pointed into the flight). The handrail sits
 * at gelaenderHoehe() above the nosing line like a railing; the wall is assumed at the flight edge (GELAENDER_EINZUG_M outside the axis).
 * Rule check in gelaenderWarnungen: a wall handrail answers the handrail rule; the guard of the free side stays the railing's (gelaender).
 * @param {any} t stair record
 * @param {any} erg result of its type
 * @returns {WandHandlauf[]} empty without `handlauf_wand` or with "keins"
 */
export function wandHandlaufLinien(t, erg) {
  const w = t?.handlauf_wand;
  if (!erg || w == null || w === "keins" || !GELAENDER_SEITEN.includes(w)) return [];
  const seiten = /** @type {Array<"links"|"rechts">} */ (w === "beide" ? ["links", "rechts"] : [w]);
  const linie = randLinie(t, erg), hoehe_m = gelaenderHoehe(t), ringe = koerperRinge(erg);
  return seiten.map((seite) => {
    const punkte = linie(seite);
    const gegenueber = linie(seite === "links" ? "rechts" : "links");
    /** nearest point of the other edge line to (x, z) */
    const naechster = (/** @type {number} */ x, /** @type {number} */ z) => {
      let best = { x: gegenueber[0]?.x ?? x, z: gegenueber[0]?.z ?? z }, d2 = Infinity;
      for (let i = 0; i < gegenueber.length - 1; i += 1) {
        const a = gegenueber[i], b = gegenueber[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
        const f = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
        const px = a.x + dx * f, pz = a.z + dz * f, d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < d2) { d2 = d; best = { x: px, z: pz }; }
      }
      return best;
    };
    /** @type {HalterPunkt[]} */
    const halter = [];
    for (let i = 0; i < punkte.length - 1; i += 1) {
      const p = punkte[i], q = punkte[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l < 1e-6) continue;
      // plan normal of the segment, turned to point away from the other edge of the flight (towards the wall of this side)
      let nx = -(q.z - p.z) / l, nz = (q.x - p.x) / l;
      const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, o = naechster(mx, mz);
      const weg_m = nx * (mx - o.x) + nz * (mz - o.z);
      let drehen = weg_m < 0;
      if (Math.abs(weg_m) < SEITE_TOLERANZ_M) {
        // the piece across the eye before a deep landing: the other edge lies sideways and says nothing (finding BIB-7) — then away
        // from the side where the stair body (the landing) lies, as for the posts
        const d = SEITLICH_ABSTAND_M + 0.05;
        const plus = ringe.some((R) => imRing({ x: mx + nx * d, z: mz + nz * d }, R)), minus = ringe.some((R) => imRing({ x: mx - nx * d, z: mz - nz * d }, R));
        if (plus !== minus) drehen = plus;
      }
      if (drehen) { nx = -nx; nz = -nz; }
      const n = Math.max(1, Math.ceil(l / HALTER_ABSTAND_M - 1e-9));
      // brackets at both ends and evenly between; the start of a segment is the end of the one before (no double bracket at a corner)
      for (let k = 0; k <= n; k += 1) {
        if (k === 0 && halter.length) continue;
        const f = k / n;
        halter.push({ x: r3(p.x + (q.x - p.x) * f), z: r3(p.z + (q.z - p.z) * f), h: p.h + (q.h - p.h) * f, nx: r3(nx) + 0, nz: r3(nz) + 0 }); // + 0: no negative zero
      }
    }
    return { seite, punkte, hoehe_m, halter };
  });
}

/**
 * Positions of the infill bars along a railing line: every STAB_LICHT_M + STAB_M along the plan length, first and last at the ends, each
 * with the nosing height interpolated there. For 3D (and counting). Square, flat steel and round stainless bars share the spacing (the
 * clear gap of a flat bar seen across the railing is wider by STAB_M − FLACHSTAHL_M.dicke = 1 cm, of a round bar by STAB_M − RUNDSTAB_M
 * = 8 mm, both still below 12 cm). Empty for glass or none.
 * @param {GelaenderLinie} g
 * @returns {GelaenderPunkt[]}
 */
export function gelaenderStaebe(g) {
  if ((g.fuellung !== "staebe" && g.fuellung !== "flachstahl" && g.fuellung !== "rundstab") || g.punkte.length < 2) return [];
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
