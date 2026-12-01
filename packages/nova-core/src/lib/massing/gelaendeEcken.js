// Terrain heights typed in per building corner (W-1118-23, rest of 108-10; user 22.11.2026: "Höhen je Gebäudeecke direkt eingeben
// (steigend/fallend) ohne Sandkasten"). A planner usually knows the ground at the four corners of the house from the survey or the
// site plan — existing ground and new ground — and wants the slope from them without modelling a sandbox raster.
//
// Store: model field `gelaende_layer` (FACHLAYER-SCHEMA.md, version 1) = { punkte: [{x, z, bestand_m?, neu_m?}] }, x/z in MODEL
// metres (x east, z south), heights in m relative to ±0,00. The points are terrain points, not corner indices: they stay valid when
// the footprint changes (a moved house stands on the same ground), and survey points away from the house fit the same list later.
//
// Surface through the points (rasterAusPunkten): least-squares surface a + b·x + c·z + d·x·z (bilinear) through ≥ 4 points, a plane
// through 3, a line through 2, a level through 1 — each step only when the points determine it (no near-singular fit); then the
// residuals are spread by inverse distance weighting, so the surface passes EXACTLY through every point [ASSUMED: the usual way to
// interpolate a few survey points; with the four corners of a rectangular house the bilinear surface already fits them exactly].
// The surface is sampled on a raster (gelaende.js format, model metres) around the footprint, so profiles, checks, 3D, IFC and the
// exposé read it like a sandbox raster (gelaendeEbenen.js) — no second terrain path. A bilinear surface is reproduced exactly by the
// bilinear raster interpolation (on every axis-parallel cell it IS bilinear); only the IDW part of irregular point sets is approximated.
//
// In: stored layer, footprint in model metres. Out: rasters, corner rows for the panel, a new layer after an edit. Pure, no DOM.

/** @typedef {import("./gelaende.js").Gelaende} Gelaende */
/** @typedef {{x: number, z: number}} PktXZ  model point, m */
/** @typedef {{x: number, z: number, bestand_m?: number, neu_m?: number}} GelaendePunkt  stored terrain point, m */
/** @typedef {"bestand"|"neu"} GelaendeArt */

/** Margin of the raster around the footprint, m [ASSUMED: covers a terrace, an outside stair and the 3 m of ground drawn beyond the house in sections and elevations]. */
export const ECKEN_RAND_M = 15;
/** Raster cell, m [ASSUMED: the cell of the sandbox (gelaende.js leeresGelaende default)]. */
export const ECKEN_ZELLE_M = 1;
/** A stored point counts as standing on a corner within this distance, m [ASSUMED: drawing accuracy of a footprint corner]. */
export const ECKE_TOL_M = 0.05;
/** Highest |height| accepted for a typed value, m [ASSUMED: plausibility guard against a typed sea level (e.g. 312,40 instead of −0,60)]. */
export const ECKE_MAX_BETRAG_M = 50;

const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
const feldName = (/** @type {GelaendeArt} */ art) => (art === "neu" ? "neu_m" : "bestand_m");

/**
 * The stored layer in its normal form: only points with finite coordinates and at least one finite height.
 * @param {any} layer `gelaende_layer` as stored (or null)
 * @returns {GelaendePunkt[]}
 */
export function gelaendePunkte(layer) {
  const roh = Array.isArray(layer?.punkte) ? layer.punkte : [];
  /** @type {GelaendePunkt[]} */
  const out = [];
  for (const p of roh) {
    const x = Number(p?.x), z = Number(p?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    /** @type {GelaendePunkt} */
    const q = { x, z };
    for (const f of /** @type {Array<"bestand_m"|"neu_m">} */ (["bestand_m", "neu_m"])) {
      const v = p?.[f];
      if (v != null && v !== "" && Number.isFinite(Number(v))) q[f] = Number(v);
    }
    if (q.bestand_m != null || q.neu_m != null) out.push(q);
  }
  return out;
}

/**
 * Points of one terrain layer as {x, z, h}.
 * @param {any} layer stored `gelaende_layer`
 * @param {GelaendeArt} art
 * @returns {Array<{x: number, z: number, h: number}>}
 */
export function punkteDerArt(layer, art) {
  const f = feldName(art);
  return gelaendePunkte(layer).filter((p) => p[f] != null).map((p) => ({ x: p.x, z: p.z, h: Number(p[f]) }));
}

/** Gauss elimination with partial pivoting; null when a pivot is (relatively) tiny = the points do not determine the unknowns. */
function loese(/** @type {number[][]} */ A, /** @type {number[]} */ b) {
  const n = b.length, M = A.map((z, i) => [...z, b[i]]);
  const skala = Math.max(1e-12, ...A.flat().map(Math.abs));
  for (let k = 0; k < n; k += 1) {
    let p = k;
    for (let i = k + 1; i < n; i += 1) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (Math.abs(M[p][k]) < 1e-9 * skala) return null;
    [M[k], M[p]] = [M[p], M[k]];
    for (let i = k + 1; i < n; i += 1) { const f = M[i][k] / M[k][k]; for (let j = k; j <= n; j += 1) M[i][j] -= f * M[k][j]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i -= 1) { let s = M[i][n]; for (let j = i + 1; j < n; j += 1) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
  return x;
}

/** Least squares with basis functions; null when not determined. */
function ausgleich(/** @type {Array<{x: number, z: number, h: number}>} */ pts, /** @type {Array<(x: number, z: number) => number>} */ basis) {
  if (pts.length < basis.length) return null;
  const n = basis.length, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  for (const p of pts) {
    const f = basis.map((g) => g(p.x, p.z));
    for (let i = 0; i < n; i += 1) { b[i] += f[i] * p.h; for (let j = 0; j < n; j += 1) A[i][j] += f[i] * f[j]; }
  }
  const k = loese(A, b);
  return k ? (/** @type {number} */ x, /** @type {number} */ z) => basis.reduce((s, g, i) => s + k[i] * g(x, z), 0) : null;
}

/**
 * Height function through a few terrain points (see file head): trend surface + inverse-distance correction, exact at every point.
 * Coordinates are centred on the points' mean before the fit (keeps the normal equations well conditioned far from the origin).
 * @param {Array<{x: number, z: number, h: number}>} pts model metres / m relative to ±0,00
 * @returns {((p: PktXZ) => number)|null} null without a point
 */
export function flaecheDurchPunkte(pts) {
  const p0 = (Array.isArray(pts) ? pts : []).filter((p) => [p?.x, p?.z, p?.h].every(Number.isFinite));
  if (!p0.length) return null;
  // duplicates (same place) are merged to their mean height, else IDW divides by zero and LS counts a point twice
  /** @type {Map<string, {x: number, z: number, h: number, n: number}>} */
  const m = new Map();
  for (const p of p0) {
    const k = `${Math.round(p.x / ECKE_TOL_M)}|${Math.round(p.z / ECKE_TOL_M)}`;
    const q = m.get(k);
    if (q) { q.h += p.h; q.n += 1; } else m.set(k, { x: p.x, z: p.z, h: p.h, n: 1 });
  }
  const roh = [...m.values()].map((q) => ({ x: q.x, z: q.z, h: q.h / q.n }));
  const cx = roh.reduce((s, p) => s + p.x, 0) / roh.length, cz = roh.reduce((s, p) => s + p.z, 0) / roh.length;
  const P = roh.map((p) => ({ x: p.x - cx, z: p.z - cz, h: p.h }));
  const eins = () => 1, gx = (/** @type {number} */ x) => x, gz = (/** @type {number} */ _x, /** @type {number} */ z) => z;
  const gxz = (/** @type {number} */ x, /** @type {number} */ z) => x * z;
  let trend = (P.length >= 4 && ausgleich(P, [eins, gx, gz, gxz])) || (P.length >= 3 && ausgleich(P, [eins, gx, gz])) || null;
  if (!trend && P.length >= 2) {
    // two points (or all on one line): slope along the line through the first and the farthest point, level across it
    const a = P[0], b = P.reduce((best, q) => (Math.hypot(q.x - a.x, q.z - a.z) > Math.hypot(best.x - a.x, best.z - a.z) ? q : best), P[0]);
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l > ECKE_TOL_M) {
      const ex = (b.x - a.x) / l, ez = (b.z - a.z) / l;
      const lin = ausgleich(P.map((q) => ({ x: (q.x - a.x) * ex + (q.z - a.z) * ez, z: 0, h: q.h })), [eins, gx]);
      if (lin) trend = (x, z) => lin((x - a.x) * ex + (z - a.z) * ez, 0);
    }
  }
  if (!trend) { const mittel = P.reduce((s, q) => s + q.h, 0) / P.length; trend = () => mittel; }
  const t = trend;
  const rest = P.map((q) => ({ ...q, r: q.h - t(q.x, q.z) }));
  const mitRest = rest.some((q) => Math.abs(q.r) > 1e-9);
  return (/** @type {PktXZ} */ p) => {
    const x = p.x - cx, z = p.z - cz;
    let h = t(x, z);
    if (!mitRest) return h;
    let sw = 0, sr = 0;
    for (const q of rest) {
      const d2 = (x - q.x) ** 2 + (z - q.z) ** 2;
      if (d2 < 1e-12) return q.h;
      const w = 1 / d2; // IDW power 2 [ASSUMED: the common default (Shepard)]
      sw += w; sr += w * q.r;
    }
    h += sr / sw;
    return h;
  };
}

/**
 * Raster of one terrain layer from its typed points, covering the footprint (and the points) plus ECKEN_RAND_M on every side.
 * @param {Array<{x: number, z: number, h: number}>} pts model metres / m relative to ±0,00
 * @param {PktXZ[]|null|undefined} umriss footprint in model metres (extent of the raster); without one the points' extent counts
 * @param {{rand_m?: number, zelle_m?: number}} [opt]
 * @returns {Gelaende|null} raster in MODEL metres (its y is the model z), heights rounded to mm; null without a point
 */
export function rasterAusPunkten(pts, umriss, { rand_m = ECKEN_RAND_M, zelle_m = ECKEN_ZELLE_M } = {}) {
  const fn = flaecheDurchPunkte(pts);
  if (!fn) return null;
  const alle = [...(Array.isArray(umriss) ? umriss : []), ...pts].filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z));
  const xs = alle.map((p) => p.x), zs = alle.map((p) => p.z);
  const z0 = zelle_m > 0 ? zelle_m : ECKEN_ZELLE_M;
  // raster nodes on whole multiples of the cell: the same terrain gives the same raster wherever the footprint moves within a cell
  const x0 = Math.floor((Math.min(...xs) - rand_m) / z0) * z0, y0 = Math.floor((Math.min(...zs) - rand_m) / z0) * z0;
  const nx = Math.max(2, Math.ceil((Math.max(...xs) + rand_m - x0) / z0) + 1), ny = Math.max(2, Math.ceil((Math.max(...zs) + rand_m - y0) / z0) + 1);
  /** @type {number[]} */
  const h = [];
  for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) h.push(Math.round(fn({ x: x0 + i * z0, z: y0 + j * z0 }) * 1000) / 1000);
  return { nx, ny, zelle: z0, x0, y0, h };
}

/**
 * A new layer with one height set (or cleared) at a place: an existing point within ECKE_TOL_M is changed, else a point is added;
 * a point left without any height is dropped. The stored layer is not touched.
 * @param {any} layer stored `gelaende_layer` (or null)
 * @param {PktXZ} p place in model metres (a footprint corner)
 * @param {GelaendeArt} art which layer
 * @param {number|null} wert m relative to ±0,00; null clears it
 * @returns {{punkte: GelaendePunkt[]}} the new layer value (version stamp added by the saving hook)
 * @throws {Error} for a value outside ±ECKE_MAX_BETRAG_M (a typed sea level, not a height relative to ±0,00)
 */
export function punktSetzen(layer, p, art, wert) {
  if (wert != null && (!Number.isFinite(wert) || Math.abs(wert) > ECKE_MAX_BETRAG_M)) {
    throw new Error(`Geländehöhe ${wert} m liegt außerhalb ±${ECKE_MAX_BETRAG_M} m — Höhe relativ zu ±0,00 eingeben, nicht über NHN.`);
  }
  const f = feldName(art);
  const punkte = gelaendePunkte(layer).map((q) => ({ ...q }));
  const i = punkte.findIndex((q) => Math.hypot(q.x - p.x, q.z - p.z) <= ECKE_TOL_M);
  if (i < 0) {
    if (wert == null) return { punkte };
    const mm = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
    return { punkte: [...punkte, { x: mm(p.x), z: mm(p.z), [f]: r2(wert) }] };
  }
  if (wert == null) delete punkte[i][f]; else punkte[i][f] = r2(wert);
  return { punkte: punkte.filter((q) => q.bestand_m != null || q.neu_m != null) };
}

/**
 * Rows for the panel: one per footprint corner with the stored height (if a point stands there) and the height of the governing
 * surface at the corner (what the drawings use), per layer.
 * @param {PktXZ[]} umriss footprint in model metres
 * @param {any} layer stored `gelaende_layer`
 * @param {{bestand?: ((p: PktXZ) => number)|null, neu?: ((p: PktXZ) => number)|null}} [flaechen] governing height functions per layer
 * @returns {Array<{i: number, x: number, z: number, himmel: string, bestand: {eigen: number|null, wirksam: number|null}, neu: {eigen: number|null, wirksam: number|null}}>}
 *   himmel = compass label of the corner seen from the footprint centre ("NW", "SO" …; x east, z south)
 */
export function eckZeilen(umriss, layer, flaechen = {}) {
  const fp = Array.isArray(umriss) ? umriss : [];
  if (fp.length < 3) return [];
  const pts = gelaendePunkte(layer);
  const cx = fp.reduce((s, p) => s + p.x, 0) / fp.length, cz = fp.reduce((s, p) => s + p.z, 0) / fp.length;
  const wert = (/** @type {((p: PktXZ) => number)|null|undefined} */ fn, /** @type {PktXZ} */ p) => (typeof fn === "function" ? r2(fn(p)) : null);
  return fp.map((p, i) => {
    const q = pts.find((s) => Math.hypot(s.x - p.x, s.z - p.z) <= ECKE_TOL_M);
    const ns = p.z < cz - 1e-6 ? "N" : p.z > cz + 1e-6 ? "S" : "";
    const ow = p.x > cx + 1e-6 ? "O" : p.x < cx - 1e-6 ? "W" : "";
    return {
      i, x: p.x, z: p.z, himmel: `${ns}${ow}` || "—",
      bestand: { eigen: q?.bestand_m ?? null, wirksam: wert(flaechen.bestand, p) },
      neu: { eigen: q?.neu_m ?? null, wirksam: wert(flaechen.neu, p) },
    };
  });
}
