// 115-13 part 2 (D-115-48): the quarter-turn winder stair ("viertelgewendelt", L-shaped, winders in the corner instead of a landing) —
// the third stair type next to the straight flight (treppe.js) and the two-flight stair with landing (treppeU.js). Pure mathematics, no
// three.js, no React: the studio (3D, inspector), the plan symbol (plan/treppeWSymbol.js), the PDF/DXF plan, the IFC export
// (IfcStair QUARTER_WINDING_STAIR → one IfcStairFlight WINDER), the quantities, the section and the derived slab opening read the SAME
// result from here.
//
// Record (`customStairs[]`, lengths in m) — the straight record plus optional fields, nothing renamed (old records load unchanged):
//   {_idx, level, art: "gewendelt_viertel", start: {x, z}, richtung_grad, breite_m, steigungen?, auftritt_m?, guid?,
//    lauf1_m?, wende?: "links"|"rechts"}  (+ the railing fields of treppeGelaender.js)
//   `start` = middle of the first riser (antritt), `richtung_grad` = direction of ascent of the first leg (0 = +x, 90 = +z); the stair
//   turns by 90° to the side `wende` (same handedness as treppeU.js: "links" = a person walking up turns to their LEFT, counter-
//   clockwise from above; the left of an ascent (dx, dz) is (dz, −dx) in every view). `lauf1_m` = straight length of the walking line
//   before the turn (default: the two legs equally long).
//
// Geometry (local frame: s = along the first leg from the antritt, t = across towards the turn side; b = usable width, hb = b / 2):
//   n = round(h / 0.175) risers, s = h / n, a = 0.63 − 2 s — the same rule as every stair (treppeRegeln.js). The going a is kept ON THE
//   WALKING LINE (DIN 18065: in winding flights the going is measured on the walking line) [ASSUMED clause].
//   Walking line: middle of the flight — t = 0 along leg 1 (s = 0 … L1), a quarter circle of radius hb around the inner corner
//   C = (L1, hb) [ASSUMED: middle of the usable width, as treppeU.js; DIN 18065 §3 lets it lie in the middle part of the width], then
//   s = L1 + hb along leg 2 (t = hb … hb + L2). Length L = (n − 1) · a = L1 + π·hb/2 + L2.
//   Leg 2 occupies s ∈ [L1, L1 + b]; the outline is the L (0, −hb) → (L1 + b, −hb) → (L1 + b, hb + L2) → (L1, hb + L2) → (L1, hb) → (0, hb).
//   Winders ("Verziehen"): the riser k (k = 1 … n) crosses the walking line at u_k = (k − 1) · a. Its inner end lies at the length v_k
//   along the inner edge (leg 1 inner edge s = 0 … L1, then leg 2 inner edge from C, total L1 + L2): outside the winding zone v = u
//   (leg 1) resp. v = u − π·hb/2 (leg 2) — straight risers square to the flight; inside the zone u ∈ [L1 − zA, L1 + π·hb/2 + zB] v runs
//   linearly from L1 − zA to L1 + zB, so the corner's walking-line length is spread over the winders and the inner going stays as wide
//   as possible. zA = min(VERZIEH_STUFEN · a, L1), zB = min(VERZIEH_STUFEN · a, L2) [ASSUMED 3 treads on each side, the usual
//   "Verziehen" over several steps; way to a decided value: the office standard]. Each riser is the line from its inner point through
//   its walking-line point to the outer edge.
//
// Rules (treppeRegeln.js; every deviation is a WARNING, never a block or a silent correction — D-EFH-08):
//  - riser / going / step rule / width: DIN 18065 Tab. 1 as every stair [ASSUMED values]
//  - going at the inner edge of the usable width ≥ 0.10 m: DIN 18065 Tab. 1 note on winding flights [ASSUMED: the norm text was not at
//    hand; some commentaries give 5 cm for stairs that are not "notwendig" — way to a sourced value: DIN 18065:2020-08 Tab. 1 / §6.3]
//  - at most 18 risers without a landing: DIN 18065 §6.3 [ASSUMED clause] — a winder stair has no landing, so all risers count
//  - headroom ≥ 2.00 m over the nosing line (treppeRegeln.kopfLochBeginn) — checked by the slab opening (treppeWLoch)
//
// In:  stair record, storey height (hoehen.geschosshoehe of `level`), slab underside above the stair.
// Out: istWTreppe, treppeWBerechnen, treppeWLoch, treppeWKoerper, treppeWMengen, treppeWText.

import { SOLL_STEIGUNG_M, SCHRITTMASS_M, KOPFHOEHE_MIN_M, STANDARD_BREITE_M, LAUFPLATTE_M, r3, regelWarnungen, treppenTextAus, kopfLochBeginn, TOLERANZ_M } from "./treppeRegeln.js";
import { gelaenderWarnungen } from "./treppeGelaender.js";

/** Value of `art` of the quarter-turn winder stair. Stored as is — never rename (records keep it). */
export const TREPPE_W = "gewendelt_viertel";
/** Treads on each side of the corner over which the turn is spread (winders). [ASSUMED] 3 — usual practice, no norm value. */
export const VERZIEH_STUFEN = 3;
/** Least going at the inner edge of the usable width in winding flights, m. [ASSUMED] 0.10 m (DIN 18065 Tab. 1, to be checked). */
export const MIN_AUFTRITT_INNEN_M = 0.10;
/** Most risers in one flight without a landing (DIN 18065 §6.3). [ASSUMED] 18, the value of treppeU.MAX_STEIGUNGEN_LAUF. */
const MAX_STEIGUNGEN = 18;
/** Chords of the quarter circle of the walking line. Drawing resolution, no norm value. */
const BOGEN_TEILE = 6;

/**
 * Is the record a quarter-turn winder stair?
 * @param {any} t stair record
 * @returns {boolean}
 */
export function istWTreppe(t) {
  return t?.art === TREPPE_W;
}

/**
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {import("./treppeRegeln.js").TreppenWarnung} TreppenWarnung
 * @typedef {object} TreppeWErgebnis
 * @property {"gewendelt_viertel"} art
 * @property {number} n                 risers
 * @property {number} s_m               riser height, m
 * @property {number} a_m               going on the walking line, m
 * @property {number} schrittmass_m     2 s + a, m
 * @property {number} hoehe_m           storey height climbed, m
 * @property {number} breite_m          usable width, m
 * @property {number} lauf1_m           straight walking-line length before the turn (L1), m
 * @property {number} lauf2_m           straight walking-line length after the turn (L2), m
 * @property {number} laufLaenge_m      walking-line length (n − 1) · a, m
 * @property {number} auftrittInnen_m   least going at the inner edge, m
 * @property {number} verzogen          number of treads whose risers are not square to their leg (winders)
 * @property {PktXZ} richtung           unit vector of ascent of leg 1
 * @property {PktXZ} quer               unit vector from leg 1 towards the turn side
 * @property {PktXZ[]} umriss           outline (L shape), m
 * @property {Array<{vorne: [PktXZ, PktXZ], abstand_m: number, hoehe_m: number, innen_v_m: number, aussen_w_m: number}>} stufen
 *   one per riser: front line from the inner to the outer edge, distance along the walking line (m), top height above the storey floor
 *   (m), position along the inner edge (m) and along the outer edge (m)
 * @property {PktXZ[]} lauflinie        walking line from the antritt to the austritt
 * @property {(u: number) => PktXZ} lauflinienPunkt  plan point of the walking line at the length u (m)
 * @property {(d: number, q: number) => PktXZ} punkt  plan point at s = d along leg 1 and t = q towards the turn side, m
 * @property {TreppenWarnung[]} warnungen
 */

/**
 * Geometry and rule checks of a quarter-turn winder stair (see file head).
 * @param {any} t stair record (art "gewendelt_viertel")
 * @param {number} hoehe_m storey height the stair climbs, m (hoehen.geschosshoehe of t.level)
 * @returns {TreppeWErgebnis}
 */
export function treppeWBerechnen(t, hoehe_m) {
  const h = Math.max(0.1, Number(hoehe_m) || 0);
  const b = Math.max(0.1, Number(t?.breite_m) || STANDARD_BREITE_M);
  const hb = b / 2;
  const nOverride = Math.round(Number(t?.steigungen));
  const n = Math.max(2, Number.isFinite(nOverride) && nOverride > 0 ? nOverride : Math.round(h / SOLL_STEIGUNG_M));
  const s = h / n;
  const aOverride = Number(t?.auftritt_m);
  const a = Math.max(0.15, Number.isFinite(aOverride) && aOverride > 0 ? aOverride : SCHRITTMASS_M - 2 * s);
  const L = (n - 1) * a;
  const bogen = (Math.PI * hb) / 2; // walking-line length of the quarter circle, m
  const frei = Math.max(0, L - bogen);
  // leg 1 from the record (clamped into the stair; a stair too short for the turn ends on the arc), else both legs equally long
  const l1Wunsch = Number(t?.lauf1_m);
  const L1 = Number.isFinite(l1Wunsch) && t?.lauf1_m !== null && t?.lauf1_m !== "" ? Math.min(frei, Math.max(0, l1Wunsch)) : frei / 2;
  const L2 = frei - L1;
  const ang = ((Number(t?.richtung_grad) || 0) * Math.PI) / 180;
  const dir = { x: Math.cos(ang), z: Math.sin(ang) };
  const seite = t?.wende === "rechts" ? -1 : 1;
  // left of the ascent in the top view is (dir.z, −dir.x) — the definition of treppeU.js "Handedness"
  const quer = { x: dir.z * seite, z: -dir.x * seite };
  const x0 = Number(t?.start?.x) || 0, z0 = Number(t?.start?.z) || 0;
  const punkt = (/** @type {number} */ d, /** @type {number} */ q) => ({ x: r3(x0 + dir.x * d + quer.x * q) + 0, z: r3(z0 + dir.z * d + quer.z * q) + 0 });

  // walking line at the length u in the local frame [s, t]
  const lokalLauf = (/** @type {number} */ u) => {
    if (u <= L1) return [u, 0];
    if (u <= L1 + bogen) { const w = (u - L1) / hb; return [L1 + hb * Math.sin(w), hb - hb * Math.cos(w)]; }
    return [L1 + hb, hb + (u - L1 - bogen)];
  };
  // inner edge at the length v: leg 1 inner edge t = hb, then leg 2 inner edge s = L1 from the corner C = (L1, hb)
  const lokalInnen = (/** @type {number} */ v) => (v <= L1 ? [v, hb] : [L1, hb + (v - L1)]);
  // outer edge at the length w: t = −hb up to the outer corner (L1 + b, −hb), then s = L1 + b
  const ecke = L1 + b;
  const lokalAussen = (/** @type {number} */ w) => (w <= ecke ? [w, -hb] : [ecke, -hb + (w - ecke)]);
  const zA = Math.min(VERZIEH_STUFEN * a, L1), zB = Math.min(VERZIEH_STUFEN * a, L2);
  const u0 = L1 - zA, u1 = L1 + bogen + zB;
  const innenV = (/** @type {number} */ u) => {
    if (u <= u0) return u;
    if (u >= u1) return u - bogen;
    return u0 + ((u - u0) * (zA + zB)) / (u1 - u0);
  };
  // the riser line from the inner point through the walking-line point, cut with the outer edge (the first hit beyond the walking line)
  const aussenW = (/** @type {number[]} */ p, /** @type {number[]} */ m) => {
    const dx = m[0] - p[0], dy = m[1] - p[1];
    /** @type {number[]} */
    const treffer = [];
    // leg 1 outer edge: t = −hb, s ∈ [0, ecke]
    if (Math.abs(dy) > 1e-12) { const l = (-hb - p[1]) / dy, sx = p[0] + l * dx; if (l > 0 && sx >= -1e-9 && sx <= ecke + 1e-9) treffer.push(Math.min(ecke, Math.max(0, sx))); }
    // leg 2 outer edge: s = ecke, t ∈ [−hb, hb + L2]
    if (Math.abs(dx) > 1e-12) { const l = (ecke - p[0]) / dx, ty = p[1] + l * dy; if (l > 0 && ty >= -hb - 1e-9 && ty <= hb + L2 + 1e-9) treffer.push(ecke + Math.min(b + L2, Math.max(0, ty + hb))); }
    if (!treffer.length) return p[0] <= L1 ? p[0] : ecke + (p[1] + hb); // degenerate (point on the edge): square to the leg
    return Math.min(...treffer);
  };

  /** @type {TreppeWErgebnis["stufen"]} */
  const stufen = [];
  let innenMin = Infinity, verzogen = 0;
  for (let k = 1; k <= n; k += 1) {
    const u = (k - 1) * a;
    const v = innenV(u), m = lokalLauf(u), p = lokalInnen(v);
    const w = aussenW(p, m), o = lokalAussen(w);
    stufen.push({ vorne: [punkt(p[0], p[1]), punkt(o[0], o[1])], abstand_m: u, hoehe_m: k * s, innen_v_m: v, aussen_w_m: w });
    if (u > u0 + 1e-9 && u < u1 - 1e-9) verzogen += 1;
  }
  for (let k = 0; k < n - 1; k += 1) innenMin = Math.min(innenMin, stufen[k + 1].innen_v_m - stufen[k].innen_v_m);
  if (!Number.isFinite(innenMin)) innenMin = a;

  const lauflinie = [punkt(0, 0)];
  if (L1 > 0) lauflinie.push(punkt(L1, 0));
  for (let i = 1; i <= BOGEN_TEILE; i += 1) {
    const u = L1 + (bogen * i) / BOGEN_TEILE;
    if (u > L + 1e-9) break;
    const q = lokalLauf(u); lauflinie.push(punkt(q[0], q[1]));
  }
  { const q = lokalLauf(L); const e = punkt(q[0], q[1]); const l = lauflinie[lauflinie.length - 1]; if (Math.hypot(e.x - l.x, e.z - l.z) > 1e-3) lauflinie.push(e); }

  const umriss = [punkt(0, -hb), punkt(ecke, -hb), punkt(ecke, hb + L2), punkt(L1, hb + L2), punkt(L1, hb), punkt(0, hb)];
  /** @type {TreppenWarnung[]} */
  const warnungen = regelWarnungen(s, a, b);
  // `warn`, never `fail` (file head): DIN 18065 Tab. 1 [ASSUMED] — the winders must keep a going at the inner edge
  if (innenMin < MIN_AUFTRITT_INNEN_M - TOLERANZ_M) warnungen.push({ code: "auftritt_innen", text: "Auftritt an der Innenseite der Wendelung unter 10 cm (DIN 18065)", wert: r3(Math.max(0, innenMin)), grenze: MIN_AUFTRITT_INNEN_M });
  // `warn`, never `fail`: DIN 18065 §6.3 [ASSUMED clause] — without a landing every riser is in one flight
  if (n > MAX_STEIGUNGEN) warnungen.push({ code: "lauf_lang", text: "Mehr als 18 Steigungen in einem Lauf (DIN 18065)", wert: n, grenze: MAX_STEIGUNGEN });
  warnungen.push(...gelaenderWarnungen(t));
  return {
    art: TREPPE_W, n, s_m: s, a_m: a, schrittmass_m: 2 * s + a, hoehe_m: h, breite_m: b, lauf1_m: L1, lauf2_m: L2, laufLaenge_m: L,
    auftrittInnen_m: Math.max(0, innenMin), verzogen, richtung: dir, quer, umriss, stufen, lauflinie,
    lauflinienPunkt: (u) => { const q = lokalLauf(u); return punkt(q[0], q[1]); }, punkt: (d, q) => punkt(d, q), warnungen,
  };
}

/**
 * The slab opening above a winder stair. The headroom rule of every stair (treppeRegeln.kopfLochBeginn: 2.00 m plumb above the nosing
 * line, DIN 18065 [ASSUMED measuring basis]) gives the walking-line length u_v from which the slab must be open; the nosing line of a
 * winder stair rises with the walking line, so u_v is measured there. Opening: over leg 1 from s = u_v (when u_v ≤ L1) across the whole
 * width, the corner square and leg 2 up to the austritt — an L-shaped hexagon; when u_v lies in the turn the corner square and leg 2
 * [ASSUMED: the whole corner square, on the safe side — the winders there are not square to either leg]; when it lies on leg 2 only
 * leg 2 from there.
 * @param {any} t
 * @param {TreppeWErgebnis} erg treppeWBerechnen
 * @param {number} uk_m underside of the slab above, m above the floor the stair starts on
 * @param {{kopfhoehe_m?: number}} [opt]
 * @returns {{points: PktXZ[], laenge_m: number, breite_m: number, flaeche_m2: number, kopfhoehe_m: number, warnung: TreppenWarnung|null}|null}
 */
export function treppeWLoch(t, erg, uk_m, opt = {}) {
  const kopf = Number(opt?.kopfhoehe_m) > 0 ? Number(opt.kopfhoehe_m) : KOPFHOEHE_MIN_M;
  const uk = Number(uk_m);
  if (!Number.isFinite(uk) || uk <= 0) return null;
  const k = kopfLochBeginn(uk, erg.s_m, erg.a_m, 0, kopf);
  const L = erg.laufLaenge_m;
  if (k.d_m >= L - 0.005) return null;
  const b = erg.breite_m, hb = b / 2, L1 = erg.lauf1_m, L2 = erg.lauf2_m, bogen = (Math.PI * hb) / 2, ecke = L1 + b;
  /** @type {Array<[number, number]>} */
  let sq;
  if (k.d_m <= L1) sq = [[k.d_m, -hb], [ecke, -hb], [ecke, hb + L2], [L1, hb + L2], [L1, hb], [k.d_m, hb]];
  else if (k.d_m <= L1 + bogen) sq = [[L1, -hb], [ecke, -hb], [ecke, hb + L2], [L1, hb + L2]];
  else { const t0 = hb + (k.d_m - L1 - bogen); sq = [[L1, t0], [ecke, t0], [ecke, hb + L2], [L1, hb + L2]]; }
  // drop repeated corners (k.d_m = L1 or L2 = 0 collapse the polygon)
  const points = sq.map(([d, q]) => erg.punkt(d, q)).filter((p, i, arr) => { const v = arr[(i + arr.length - 1) % arr.length]; return Math.hypot(p.x - v.x, p.z - v.z) > 1e-3; });
  const flaeche = Math.abs(points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.z - q.x * p.z; }, 0)) / 2;
  const ds = sq.map((p) => p[0]), qs = sq.map((p) => p[1]);
  const warnung = k.kopfhoehe_m < kopf - 1e-6 ? { code: "kopfhoehe", text: "Lichte Kopfhöhe unter 2,00 m über der Lauflinie", wert: r3(k.kopfhoehe_m), grenze: kopf } : null;
  return { points, laenge_m: r3(Math.max(...ds) - Math.min(...ds)), breite_m: r3(Math.max(...qs) - Math.min(...qs)), flaeche_m2: r3(flaeche), kopfhoehe_m: r3(k.kopfhoehe_m), warnung };
}

/**
 * Bodies of a winder stair for 3D, IFC and the section: one vertical prism per tread k = 1 … n − 1 over its plan ring (between riser k
 * and riser k + 1, with the inner corner C and the outer corner where the tread spans them), top at k · s, bottom LAUFPLATTE_M under the
 * sloped plate like treppe.js treppeKoerper [ASSUMED massive flight], at least down to the floor. Heights in m above the storey floor.
 * `vorne` = ring edges that are risers (edge 0, the front line of the tread — 06.12.2026, see treppeUKoerper).
 * @param {TreppeWErgebnis} erg
 * @returns {Array<{teil: "lauf1", ring: PktXZ[], unten_m: number, oben_m: number, vorne: number[]}>}
 */
export function treppeWKoerper(erg) {
  const { s_m: s, a_m: a, breite_m: b } = erg;
  const hb = b / 2, L1 = erg.lauf1_m, ecke = L1 + b;
  const platte = LAUFPLATTE_M / (a / Math.hypot(a, s) || 1);
  const innenEcke = erg.punkt(L1, hb), aussenEcke = erg.punkt(ecke, -hb);
  /** @type {ReturnType<typeof treppeWKoerper>} */
  const out = [];
  for (let k = 1; k <= erg.n - 1; k += 1) {
    const v = erg.stufen[k - 1], w = erg.stufen[k];
    /** @type {PktXZ[]} */
    const ring = [v.vorne[0], v.vorne[1]];
    if (v.aussen_w_m < ecke - 1e-9 && w.aussen_w_m > ecke + 1e-9) ring.push(aussenEcke);
    ring.push(w.vorne[1], w.vorne[0]);
    if (v.innen_v_m < L1 - 1e-9 && w.innen_v_m > L1 + 1e-9) ring.push(innenEcke);
    const oben = k * s;
    out.push({ teil: "lauf1", ring, unten_m: Math.max(0, oben - s - platte), oben_m: oben, vorne: [0] });
  }
  return out;
}

/**
 * Quantities of a winder stair: plan area of the stair (the L outline) and the walking-line length.
 * @param {TreppeWErgebnis} erg
 * @returns {{steigungen: number, auftritte: number, laufFlaeche_m2: number, laufLaenge_m: number}}
 */
export function treppeWMengen(erg) {
  const p = erg.umriss;
  const flaeche = Math.abs(p.reduce((sum, a, i) => { const q = p[(i + 1) % p.length]; return sum + a.x * q.z - q.x * a.z; }, 0)) / 2;
  return { steigungen: erg.n, auftritte: erg.n - 1, laufFlaeche_m2: flaeche, laufLaenge_m: erg.laufLaenge_m };
}

/**
 * Plan label "16 Stg 17,5/28,0" (risers, riser / going on the walking line in cm) — the spelling of every stair type.
 * @param {TreppeWErgebnis} erg
 * @returns {string}
 */
export function treppeWText(erg) {
  return treppenTextAus(erg.n, erg.s_m, erg.a_m);
}

