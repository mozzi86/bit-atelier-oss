// xrPasspunkte.js — puts the 1:1 model onto the real site in an AR session, by control points (Plan 2030 D1).
//
// Why by hand: a WebXR session knows neither north nor a position on earth (its origin is where it was started), so the georeference alone
// cannot place anything. The person shows at least two points: either marks with known coordinates (survey, bauaufnahme_layer.passpunkte) or
// points picked on the model. Two points give position, height and direction; the scale stays 1 — a different distance is an ERROR of
// pointing or of the model and is reported, never stretched away.
//
// Axes: model/world x = plan right, y = up, z = plan down (metres). Georeference: nullpunkt_e/_n = grid coordinates of the model origin,
// drehung_grad = bearing of the plan's "up" direction, clockwise from grid north (same sense as nordwinkel.js) [ASSUMED for the survey field,
// whose text only says "clockwise from grid north"], okff_eg_nhn = NHN height of model y = 0. UTM scale is ignored (≤ 4 cm on 100 m, warned
// about in bauaufnahme.js).
//
// In:  plain numbers. Out: drehungFehlt, geoZuModell, modellZuGeo, passpunkteAus, bodenPunkt, passpunkteAusrichten. Pure, no three.

/** [ASSUMED] Two points closer than this give no usable direction, m (1 cm of pointing error would turn a 20 m house by 10 cm). */
export const MIN_ABSTAND_M = 2;
/** [ASSUMED] Above this deviation the alignment is reported as a warning, m (tracking and pointing by hand reach a few centimetres). */
export const WARN_ABWEICHUNG_M = 0.05;
/** [ASSUMED] Farthest floor point that may be shown, m — a flat ray far away misses by decimetres. */
export const MAX_ZEIGEN_M = 6;

/** @typedef {{nullpunkt_e: number|null, nullpunkt_n: number|null, okff_eg_nhn: number|null, drehung_grad: number|null}} GeoRef */

const gesetzt = (/** @type {any} */ g) => !!g && Number.isFinite(g.nullpunkt_e) && Number.isFinite(g.nullpunkt_n);

/**
 * Project origin entered but no rotation: every conversion then takes plan-up as grid north. A stored 0 counts as entered.
 * @param {any} g bauaufnahme_layer.georeferenz @returns {boolean}
 */
export function drehungFehlt(g) {
  return gesetzt(g) && (g.drehung_grad == null || g.drehung_grad === "");
}

/**
 * @param {GeoRef|null|undefined} g @param {{e: number, n: number, h?: number|null}} p  Grid coordinates, m; h NHN, m
 * @returns {[number, number, number]|null} model point, m; null without an origin. Without heights: y = 0 (floor level) [ASSUMED]
 */
export function geoZuModell(g, p) {
  if (!gesetzt(g) || !Number.isFinite(p?.e) || !Number.isFinite(p?.n)) return null;
  const w = ((Number(g?.drehung_grad) || 0) * Math.PI) / 180, de = p.e - Number(g?.nullpunkt_e), dn = p.n - Number(g?.nullpunkt_n);
  const hoehe = p.h != null && g?.okff_eg_nhn != null ? p.h - g.okff_eg_nhn : 0;
  return [de * Math.cos(w) - dn * Math.sin(w), hoehe, -(de * Math.sin(w) + dn * Math.cos(w))];
}

/**
 * @param {GeoRef|null|undefined} g @param {readonly number[]} m  Model point [x, y, z], m
 * @returns {{e: number, n: number, h: number|null}|null} grid coordinates, m; h null without okff_eg_nhn
 */
export function modellZuGeo(g, m) {
  if (!gesetzt(g)) return null;
  const w = ((Number(g?.drehung_grad) || 0) * Math.PI) / 180, auf = -m[2];
  return { e: Number(g?.nullpunkt_e) + m[0] * Math.cos(w) + auf * Math.sin(w), n: Number(g?.nullpunkt_n) - m[0] * Math.sin(w) + auf * Math.cos(w), h: g?.okff_eg_nhn != null ? g.okff_eg_nhn + m[1] : null };
}

/**
 * The surveyed marks as model points; [] when fewer than two are usable (then the person picks points on the model).
 * @param {{georeferenz?: any, passpunkte?: Array<{name: string, e: number|null, n: number|null, h: number|null}>}|null|undefined} layer bauaufnahme_layer
 * @returns {Array<{name: string, welt: [number, number, number]}>}
 */
export function passpunkteAus(layer) {
  const l = (layer?.passpunkte || []).flatMap((p) => {
    const welt = p.e == null || p.n == null ? null : geoZuModell(layer?.georeferenz, { e: Number(p.e), n: Number(p.n), h: p.h });
    return welt ? [{ name: String(p.name), welt }] : [];
  });
  return l.length >= 2 ? l : [];
}

/**
 * Where a ray meets the real floor (user space y = 0).
 * @param {readonly number[]} ursprung @param {readonly number[]} richtung  User space, m
 * @returns {[number, number, number]|null} null: not downwards or farther away than MAX_ZEIGEN_M
 */
export function bodenPunkt(ursprung, richtung) {
  if (!(richtung[1] < -1e-6)) return null;
  const s = -ursprung[1] / richtung[1];
  const p = /** @type {[number, number, number]} */ ([ursprung[0] + richtung[0] * s, 0, ursprung[2] + richtung[2] * s]);
  return s > 0 && Math.hypot(p[0] - ursprung[0], p[2] - ursprung[2]) <= MAX_ZEIGEN_M ? p : null;
}

/**
 * Least-squares placement of the person (rig, scale 1) so that every real point shows its model point.
 * @param {Array<{welt: readonly number[], user: readonly number[]}>} paare  World = model, user = real, m
 * @returns {{rig: {x: number, y: number, z: number, drehungRad: number, massstab: number}, abweichung_m: number}}  largest remaining horizontal or vertical distance
 * @throws {Error} fewer than two pairs, or points too close to each other
 */
export function passpunkteAusrichten(paare) {
  if (paare.length < 2) throw new Error("Zum Ausrichten braucht es zwei Passpunkte");
  const mittel = (/** @type {'welt'|'user'} */ k, /** @type {number} */ i) => paare.reduce((s, p) => s + p[k][i], 0) / paare.length;
  const w = [mittel("welt", 0), mittel("welt", 1), mittel("welt", 2)], u = [mittel("user", 0), mittel("user", 1), mittel("user", 2)];
  const weit = (/** @type {'welt'|'user'} */ k) => Math.max(...paare.flatMap((a) => paare.map((b) => Math.hypot(a[k][0] - b[k][0], a[k][2] - b[k][2]))));
  if (weit("welt") < MIN_ABSTAND_M || weit("user") < MIN_ABSTAND_M) throw new Error("Passpunkte liegen zu nah beieinander — mindestens 2 m Abstand");
  let s = 0, c = 0;
  for (const p of paare) {
    const ux = p.user[0] - u[0], uz = p.user[2] - u[2], wx = p.welt[0] - w[0], wz = p.welt[2] - w[2];
    s += uz * wx - ux * wz; c += ux * wx + uz * wz;
  }
  const a = Math.atan2(s, c), ca = Math.cos(a), sa = Math.sin(a); // rotation about y as in xrSitzung drehY
  const rig = { x: w[0] - (u[0] * ca + u[2] * sa), y: w[1] - u[1], z: w[2] - (-u[0] * sa + u[2] * ca), drehungRad: a, massstab: 1 };
  const abweichung_m = Math.max(...paare.map((p) => Math.max(
    Math.hypot(rig.x + p.user[0] * ca + p.user[2] * sa - p.welt[0], rig.z - p.user[0] * sa + p.user[2] * ca - p.welt[2]), Math.abs(rig.y + p.user[1] - p.welt[1]))));
  return { rig, abweichung_m };
}
