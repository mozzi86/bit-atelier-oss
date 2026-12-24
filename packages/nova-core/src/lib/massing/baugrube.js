// Building pit (Baugrube) of a project with a basement: excavation with working space and slopes, soil layers (topsoil / soil /
// rock), footings below the slab, backfill, haulage with a bulking factor and the topsoil stockpile.
// The computation is a port of a raster computation in Python/NumPy (checked against its results in
// tests/unit/baugrube.test.js - the same method, so no independent proof), generalised:
// footprint, basement level and the EXISTING ground come from the building model (gelaendeEbenen: survey raster, heights per corner or
// the elevation model).
//
// Geometry. The pit floor is the bounding box of the footprint grown by the working space, at the formation level
// (OKFF of the lowest basement − floor build-up − slab − gravel). Outside the floor the pit surface rises with the slope angle over
// the Euclidean distance to the floor (rounded corners, as an excavator cuts them); it ends where it meets the existing ground. The
// volume is integrated on a raster (default cell 0,10 m), so a sloping site gives a different height on every side.
// [ASSUMED] the bounding box: right for the rectangular houses this is used for; an L-shaped basement gets a too large pit (warned).
//
// Norms and sources: slope angles without calculation DIN 4124 (2012) 4.2.4: 45° non-cohesive or soft cohesive, 60° stiff / semi-solid
// cohesive, 80° rock — a slope in an inclined site is a "disturbing influence" (the stability must be checked, `hinweise`). Topsoil
// stockpile ≤ 2 m high (DIN 19731 / DIN 18915). Bulking factor: user value (rock is rather 1,3–1,5).
//
// In: footprint (model metres), basement level, existing ground raster (gelaende.js format, model metres, heights rel. ±0,00), optional
// new ground raster, parameters. Out: volumes in m³ (solid unless named lose), areas in m², the slope top line for the plan, profiles
// for sections. Pure module, no DOM.
import { gelaendeEbenen, hoeheBei, rasterGueltig } from "./gelaendeEbenen.js";
import { startLageSite } from "./lage.js";
import { elevationOf } from "../bauteil/hoehen.js";

/** @typedef {import("./gelaende.js").Gelaende} Gelaende */
/** @typedef {{x: number, z: number}} PktXZ  model point, m (x east, z south) */

/**
 * Default parameters (all lengths in m, angle in degrees). [ASSUMED] office values, assumption, unless noted.
 * Stored per project in the building model field `baugrube_layer` (FACHLAYER-SCHEMA.md, version 1); missing keys take these.
 */
export const BAUGRUBE_STANDARD = Object.freeze({
  arbeitsraum_m: 1.2,          // working space around the basement wall (office value, assumption; DIN 4124 minimum is 0,50–0,60)
  boeschung_grad: 60,          // 45 | 60 | 80 (DIN 4124 without calculation)
  mutterboden_m: 0.45,         // topsoil thickness (office value, assumption: 40–50 cm)
  fels_ab_m: 2.0,              // rock from this depth below existing ground [ASSUMED until the soil report]
  auflockerung: 1.2,           // bulking factor solid → loose (office value, assumption)
  rand_oberboden_m: 1.0,       // topsoil also stripped around the top of the slope (machine track) [ASSUMED]
  aufbau_kg_m: 0.15,           // floor build-up of the basement (screed + insulation) [ASSUMED]
  platte_m: 0.25,              // basement slab [ASSUMED]
  schotter_m: 0.15,            // capillary-breaking gravel / blinding [ASSUMED]
  streifen_b_m: 0.6, streifen_h_m: 0.4,      // strip footing below the outer walls [ASSUMED → structural engineer]
  einzel_a_m: 1.2, einzel_h_m: 0.5, einzel_anzahl: 9,  // pad footings, 3 × 3 grid (corners, edge middles, centre) [ASSUMED]
  oberboden_neu_m: 0.3,        // topsoil put back on the backfill [ASSUMED]
  miete_h_m: 2.0,              // stockpile height (DIN 19731)
  verfuellung: /** @type {"kies"|"eigen"} */ ("kies"), // "kies" = backfill with imported gravel (own cohesive soil carted away) | "eigen" = own soil
  zelle_m: 0.1,                // integration cell
  // Terrace on the backfill (strip footing on driven piles, see baugrubeTerrasse()):
  terr_pfahl_abstand_m: 2.0,   // driven precast piles under the terrace strip footing, spacing ≤ 2,0 m [ASSUMED → structural engineer]
  terr_frosttiefe_m: 0.8,      // underside of the terrace strip footing below the terrace top (frost-free depth) [ASSUMED]
  pfahl_einbindung_m: 1.5,     // pile embedment below the backfill into undisturbed ground [ASSUMED → soil report]
});

/** Allowed slope angles without calculation (DIN 4124), degrees. */
export const BOESCHUNG_WINKEL = Object.freeze([45, 60, 80]);

const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;
const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

/**
 * The stored layer completed with the defaults; non-finite or out-of-range values fall back.
 * @param {any} layer `baugrube_layer` as stored (or null)
 * @returns {typeof BAUGRUBE_STANDARD}
 */
export function baugrubeParameter(layer) {
  /** @type {Record<string, any>} */
  const p = { ...BAUGRUBE_STANDARD };
  if (layer && typeof layer === "object") {
    for (const [k, v] of Object.entries(BAUGRUBE_STANDARD)) {
      const w = layer[k];
      if (typeof v === "number" && Number.isFinite(Number(w)) && Number(w) >= 0) p[k] = Number(w);
      if (typeof v === "string" && typeof w === "string") p[k] = w;
    }
  }
  if (!(p.boeschung_grad > 10 && p.boeschung_grad <= 90)) p.boeschung_grad = BAUGRUBE_STANDARD.boeschung_grad;
  if (!(p.auflockerung >= 1)) p.auflockerung = BAUGRUBE_STANDARD.auflockerung;
  if (!(p.zelle_m >= 0.02)) p.zelle_m = BAUGRUBE_STANDARD.zelle_m;
  if (!(p.terr_pfahl_abstand_m >= 0.5)) p.terr_pfahl_abstand_m = BAUGRUBE_STANDARD.terr_pfahl_abstand_m;
  if (p.verfuellung !== "eigen") p.verfuellung = "kies";
  return /** @type {any} */ (p);
}

/**
 * Bounding box of a footprint.
 * @param {PktXZ[]} umriss
 * @returns {{x0: number, x1: number, z0: number, z1: number}|null}
 */
export function umrissBox(umriss) {
  const pts = (Array.isArray(umriss) ? umriss : []).filter((p) => Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.z)));
  if (pts.length < 3) return null;
  const xs = pts.map((p) => Number(p.x)), zs = pts.map((p) => Number(p.z));
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

/**
 * Levels of the pit: underside of the slab and formation level (pit floor), m rel. ±0,00.
 * @param {number} okffKeller_m OKFF of the lowest basement, m
 * @param {typeof BAUGRUBE_STANDARD} p
 */
export function baugrubeHoehen(okffKeller_m, p) {
  const ukPlatte = okffKeller_m - p.aufbau_kg_m - p.platte_m;
  return { ukPlatte_m: r2(ukPlatte), sohle_m: r2(ukPlatte - p.schotter_m) };
}

/**
 * Footings below the slab: strip along the outer walls (centre line 0,20 inside the outer face) and pads on a 3 × 3 grid.
 * @param {{x0: number, x1: number, z0: number, z1: number}} box footprint box
 * @param {typeof BAUGRUBE_STANDARD} p
 */
export function baugrubeFundamente(box, p) {
  const a = 0.2;
  const L = 2 * ((box.x1 - box.x0 - 2 * a) + (box.z1 - box.z0 - 2 * a));
  const xs = [box.x0 + a, (box.x0 + box.x1) / 2, box.x1 - a], zs = [box.z0 + a, (box.z0 + box.z1) / 2, box.z1 - a];
  const pads = Math.round(p.einzel_anzahl) === 9 ? xs.flatMap((x) => zs.map((z) => ({ x, z }))) : [];
  const unterSohle = (/** @type {number} */ h) => Math.max(0, h - p.schotter_m);   // footing depth below the slab minus the gravel layer
  return {
    streifen_m: r2(L), pads,
    aushub_m3: L * p.streifen_b_m * unterSohle(p.streifen_h_m) + pads.length * p.einzel_a_m ** 2 * unterSohle(p.einzel_h_m),
    beton_m3: L * p.streifen_b_m * p.streifen_h_m + pads.length * p.einzel_a_m ** 2 * p.einzel_h_m,
  };
}

/**
 * The pit computation.
 * @param {{umriss: PktXZ[], okffKeller_m: number, bestand: Gelaende|null, neu?: Gelaende|null, parameter?: any}} e
 * @returns {null | {
 *   parameter: typeof BAUGRUBE_STANDARD, box: {x0: number, x1: number, z0: number, z1: number}, sohle: {x0: number, x1: number, z0: number, z1: number},
 *   ukPlatte_m: number, sohle_m: number, tiefe_max_m: number, flaeche_oben_m2: number, flaeche_rand_m2: number,
 *   volumen: {grube: number, mutterboden: number, boden: number, fels: number, fundamente: number, aushub: number, aushub_lose: number,
 *     mutterboden_lose: number, verfuellung: number, abfuhr_lose: number, kies: number, beton_fundamente: number},
 *   miete_flaeche_m2: number, fundamente: ReturnType<typeof baugrubeFundamente>, oberkante: PktXZ[], hinweise: string[]}}
 *   null without footprint or existing ground
 */
export function baugrubeBerechnen({ umriss, okffKeller_m, bestand, neu = null, parameter = null }) {
  const box = umrissBox(umriss);
  if (!box || !rasterGueltig(bestand) || !Number.isFinite(Number(okffKeller_m))) return null;
  const g = /** @type {Gelaende} */ (bestand);
  const p = baugrubeParameter(parameter);
  const { ukPlatte_m, sohle_m } = baugrubeHoehen(Number(okffKeller_m), p);
  const tb = Math.tan((p.boeschung_grad * Math.PI) / 180);
  const s = { x0: box.x0 - p.arbeitsraum_m, x1: box.x1 + p.arbeitsraum_m, z0: box.z0 - p.arbeitsraum_m, z1: box.z1 + p.arbeitsraum_m };
  // reach of the slope: the highest ground within a generous margin decides how far the pit can open
  let gokMax = -Infinity;
  for (let i = 0; i <= 20; i += 1) for (let j = 0; j <= 20; j += 1) {
    const x = s.x0 - 15 + ((s.x1 - s.x0 + 30) * i) / 20, z = s.z0 - 15 + ((s.z1 - s.z0 + 30) * j) / 20;
    gokMax = Math.max(gokMax, hoeheBei(g, { x, z }));
  }
  const reichweite = Math.max(0, gokMax - sohle_m) / tb + p.rand_oberboden_m + 0.5;
  const h = p.zelle_m, a = h * h;
  const neuOk = rasterGueltig(neu);
  let grube = 0, mb = 0, fels = 0, oben = 0, rand = 0, verf = 0, tiefeMax = 0;
  for (let x = s.x0 - reichweite + h / 2; x < s.x1 + reichweite; x += h) {
    for (let z = s.z0 - reichweite + h / 2; z < s.z1 + reichweite; z += h) {
      const dx = Math.max(s.x0 - x, x - s.x1, 0), dz = Math.max(s.z0 - z, z - s.z1, 0), d = Math.hypot(dx, dz);
      const flaeche = sohle_m + d * tb, gok = hoeheBei(g, { x, z }), t = gok - flaeche;
      if (t > 0) {
        grube += t * a; oben += a; tiefeMax = Math.max(tiefeMax, t);
        mb += Math.min(t, p.mutterboden_m) * a;
        fels += Math.max(0, t - p.fels_ab_m) * a;
        const imHaus = x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;
        if (!imHaus) {
          // backfill up to the new ground minus the topsoil put back (without a new ground: the existing one)
          const ziel = (neuOk ? hoeheBei(/** @type {Gelaende} */ (neu), { x, z }) : gok) - p.oberboden_neu_m;
          verf += Math.max(0, ziel - flaeche) * a;
        }
      } else if (d <= (gok - sohle_m) / tb + p.rand_oberboden_m) {
        rand += a;
      }
    }
  }
  const f = baugrubeFundamente(box, p);
  const mutterboden = mb + rand * p.mutterboden_m;
  const aushub = grube + rand * p.mutterboden_m + f.aushub_m3;
  const boden = aushub - mutterboden - fels;           // cohesive soil incl. the footing trenches
  const eigenVerfuellt = p.verfuellung === "eigen" ? Math.min(verf, boden + fels) : 0;
  const abfuhrFest = boden + fels - eigenVerfuellt;
  const volumen = {
    grube: r1(grube), mutterboden: r1(mutterboden), boden: r1(boden), fels: r1(fels), fundamente: r1(f.aushub_m3),
    aushub: r1(aushub), aushub_lose: r1(aushub * p.auflockerung), mutterboden_lose: r1(mutterboden * p.auflockerung),
    verfuellung: r1(verf), abfuhr_lose: r1(abfuhrFest * p.auflockerung), kies: r1(p.verfuellung === "kies" ? verf : 0),
    beton_fundamente: r1(f.beton_m3),
  };
  /** @type {string[]} */
  const hinweise = [];
  const ecken = [{ x: s.x0, z: s.z0 }, { x: s.x1, z: s.z0 }, { x: s.x1, z: s.z1 }, { x: s.x0, z: s.z1 }].map((q) => hoeheBei(g, q));
  if (Math.max(...ecken) - Math.min(...ecken) > 0.2) hinweise.push("hang");
  if (tiefeMax > 5) hinweise.push("tiefe_ueber_5m");
  if (p.boeschung_grad > 60 && p.fels_ab_m > 0.5) hinweise.push("winkel_nur_fels");
  if (p.verfuellung === "eigen") hinweise.push("eigen_bindig");
  if (Array.isArray(umriss) && umriss.length > 4) hinweise.push("umriss_box");
  return {
    parameter: p, box, sohle: s, ukPlatte_m, sohle_m, tiefe_max_m: r2(tiefeMax), flaeche_oben_m2: r1(oben), flaeche_rand_m2: r1(rand),
    volumen, miete_flaeche_m2: r1((mutterboden * p.auflockerung) / (p.miete_h_m * 0.6)), fundamente: f,
    oberkante: baugrubeOberkante(g, s, sohle_m, tb), hinweise,
  };
}

/**
 * Top line of the slope (where the pit surface meets the existing ground) as a closed polygon, for the plan: along the pit floor
 * boundary (sides and rounded corners) each sample is pushed outwards until ground and slope meet (bisection).
 * @param {Gelaende} g existing ground @param {{x0: number, x1: number, z0: number, z1: number}} s pit floor
 * @param {number} sohle_m @param {number} tb tangent of the slope angle
 * @returns {PktXZ[]}
 */
export function baugrubeOberkante(g, s, sohle_m, tb) {
  /** @type {Array<{p: PktXZ, n: PktXZ}>} */
  const proben = [];
  const kante = (/** @type {PktXZ} */ a, /** @type {PktXZ} */ b, /** @type {PktXZ} */ n) => {
    for (let k = 0; k < 12; k += 1) proben.push({ p: { x: a.x + ((b.x - a.x) * k) / 12, z: a.z + ((b.z - a.z) * k) / 12 }, n });
  };
  const bogen = (/** @type {PktXZ} */ c, /** @type {number} */ w0) => {
    for (let k = 0; k < 6; k += 1) { const w = w0 + (k / 6) * (Math.PI / 2); proben.push({ p: c, n: { x: Math.cos(w), z: Math.sin(w) } }); }
  };
  // clockwise in plan (x east, z south): north side west → east, NE corner, east side, SE corner, south side, SW corner, west side, NW
  kante({ x: s.x0, z: s.z0 }, { x: s.x1, z: s.z0 }, { x: 0, z: -1 }); bogen({ x: s.x1, z: s.z0 }, -Math.PI / 2);
  kante({ x: s.x1, z: s.z0 }, { x: s.x1, z: s.z1 }, { x: 1, z: 0 }); bogen({ x: s.x1, z: s.z1 }, 0);
  kante({ x: s.x1, z: s.z1 }, { x: s.x0, z: s.z1 }, { x: 0, z: 1 }); bogen({ x: s.x0, z: s.z1 }, Math.PI / 2);
  kante({ x: s.x0, z: s.z1 }, { x: s.x0, z: s.z0 }, { x: -1, z: 0 }); bogen({ x: s.x0, z: s.z0 }, Math.PI);
  return proben.map(({ p, n }) => {
    const f = (/** @type {number} */ d) => hoeheBei(g, { x: p.x + n.x * d, z: p.z + n.z * d }) - (sohle_m + d * tb);
    let lo = 0, hi = 40;
    if (f(lo) <= 0) return { x: r2(p.x), z: r2(p.z) };
    for (let k = 0; k < 40; k += 1) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    return { x: r2(p.x + n.x * lo), z: r2(p.z + n.z * lo) };
  });
}

/**
 * Section through the pit along x (achse "x", at z = lage) or along z (achse "z", at x = lage): existing ground and pit surface.
 * @param {Gelaende} g existing ground @param {ReturnType<typeof baugrubeBerechnen>} b result
 * @param {"x"|"z"} achse @param {number} lage m @param {number} [schritte]
 * @returns {Array<{s: number, gok: number, grube: number}>} s = position along the axis, m; heights m rel. ±0,00
 */
export function baugrubeSchnitt(g, b, achse, lage, schritte = 240) {
  if (!b) return [];
  const s = b.sohle, tb = Math.tan((b.parameter.boeschung_grad * Math.PI) / 180);
  const von = (achse === "x" ? s.x0 : s.z0) - 8, bis = (achse === "x" ? s.x1 : s.z1) + 8;
  /** @type {Array<{s: number, gok: number, grube: number}>} */
  const out = [];
  for (let k = 0; k <= schritte; k += 1) {
    const t = von + ((bis - von) * k) / schritte;
    const x = achse === "x" ? t : lage, z = achse === "x" ? lage : t;
    const dx = Math.max(s.x0 - x, x - s.x1, 0), dz = Math.max(s.z0 - z, z - s.z1, 0);
    const gok = hoeheBei(g, { x, z });
    out.push({ s: r2(t), gok: r2(gok), grube: r2(Math.min(gok, b.sohle_m + Math.hypot(dx, dz) * tb)) });
  }
  return out;
}

/** @typedef {{x0: number, x1: number, z0: number, z1: number, ok_m: number}} TerrassenFlaeche  axis-parallel, model m; ok_m = top rel. ±0,00 */

/**
 * The terrace areas of a building model: the areas of kind "terrasse" of the exposé surroundings (expose_layer.umfeld.flaechen, the one
 * place a terrace is drawn today; W-1118-28). Axis-parallel rectangles in model metres.
 * @param {any} modell BimModel record
 * @returns {TerrassenFlaeche[]}
 */
export function terrassenAusModell(modell) {
  const flaechen = modell?.expose_layer?.umfeld?.flaechen;
  if (!Array.isArray(flaechen)) return [];
  return flaechen.filter((f) => f?.art === "terrasse" && ["x0", "x1", "z0", "z1"].every((k) => Number.isFinite(Number(f[k]))))
    .map((f) => ({ x0: Math.min(+f.x0, +f.x1), x1: Math.max(+f.x0, +f.x1), z0: Math.min(+f.z0, +f.z1), z1: Math.max(+f.z0, +f.z1),
      ok_m: Number.isFinite(Number(f.oberkante_m)) ? Number(f.oberkante_m) : 0 }))
    .filter((f) => f.x1 - f.x0 > 0.01 && f.z1 - f.z0 > 0.01);
}

/**
 * Outer edges of the terrace areas that need a strip footing: every edge of the union of the rectangles that does not lie against the
 * house (the house carries that side) — split where other rectangles or the house begin, collinear pieces joined again.
 * [ASSUMED] every free outer edge gets a footing, the short end edges too (they lie on the backfill as well).
 * @param {TerrassenFlaeche[]} terrassen @param {{x0: number, x1: number, z0: number, z1: number}} haus footprint box
 * @returns {Array<{a: PktXZ, b: PktXZ, ok_m: number}>}
 */
export function terrassenKanten(terrassen, haus) {
  const EPS = 0.01;
  const drin = (/** @type {{x0: number, x1: number, z0: number, z1: number}} */ r, /** @type {number} */ x, /** @type {number} */ z) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
  const allesX = [...new Set([...terrassen.flatMap((r) => [r.x0, r.x1]), haus.x0, haus.x1])].sort((a, b) => a - b);
  const allesZ = [...new Set([...terrassen.flatMap((r) => [r.z0, r.z1]), haus.z0, haus.z1])].sort((a, b) => a - b);
  /** @type {Array<{a: PktXZ, b: PktXZ, ok_m: number}>} */
  const stuecke = [];
  for (const r of terrassen) {
    // [fixed coordinate, axis, from, to, outward normal sign]
    const kanten = /** @type {Array<["x"|"z", number, number, number, number]>} */ ([["z", r.z0, r.x0, r.x1, -1], ["z", r.z1, r.x0, r.x1, 1], ["x", r.x0, r.z0, r.z1, -1], ["x", r.x1, r.z0, r.z1, 1]]);
    for (const [fest, wert, von, bis, n] of kanten) {
      const teile = [von, ...(fest === "z" ? allesX : allesZ).filter((t) => t > von + 1e-9 && t < bis - 1e-9), bis];
      for (let i = 0; i + 1 < teile.length; i += 1) {
        const m = (teile[i] + teile[i + 1]) / 2;
        const aussen = fest === "z" ? { x: m, z: wert + n * EPS } : { x: wert + n * EPS, z: m };
        if (terrassen.some((q) => drin(q, aussen.x, aussen.z)) || drin(haus, aussen.x, aussen.z)) continue; // inside: shared edge or house wall
        stuecke.push(fest === "z"
          ? { a: { x: teile[i], z: wert }, b: { x: teile[i + 1], z: wert }, ok_m: r.ok_m }
          : { a: { x: wert, z: teile[i] }, b: { x: wert, z: teile[i + 1] }, ok_m: r.ok_m });
      }
    }
  }
  // join collinear pieces that touch (same line, same top)
  /** @type {Array<{a: PktXZ, b: PktXZ, ok_m: number}>} */
  const linien = [];
  for (const s of stuecke.sort((u, v) => u.a.z - v.a.z || u.a.x - v.a.x)) {
    const waagrecht = Math.abs(s.a.z - s.b.z) < 1e-9;
    const l = linien.find((q) => q.ok_m === s.ok_m && (waagrecht
      ? Math.abs(q.a.z - q.b.z) < 1e-9 && Math.abs(q.a.z - s.a.z) < 1e-9 && Math.abs(q.b.x - s.a.x) < 1e-9
      : Math.abs(q.a.x - q.b.x) < 1e-9 && Math.abs(q.a.x - s.a.x) < 1e-9 && Math.abs(q.b.z - s.a.z) < 1e-9));
    if (l) l.b = s.b; else linien.push({ a: { ...s.a }, b: { ...s.b }, ok_m: s.ok_m });
  }
  return linien;
}

/**
 * Terrace on the backfill: strip footing along the free outer edges of the terrace areas, carried by driven piles at most
 * terr_pfahl_abstand_m apart; each pile runs from the footing underside (terrace top − terr_frosttiefe_m) through the backfill into the
 * undisturbed ground below it (the pit surface where the pile stands over the pit, else the existing ground) plus pfahl_einbindung_m.
 * Works for any rectangles; the footing underside is measured from the terrace top.
 * @param {{ergebnis: NonNullable<ReturnType<typeof baugrubeBerechnen>>, bestand: Gelaende, terrassen: TerrassenFlaeche[]}} e
 * @returns {null | {linien: Array<{a: PktXZ, b: PktXZ, ok_m: number, laenge_m: number}>, streifen_m: number,
 *   pfaehle: Array<{x: number, z: number, laenge_m: number, uk_streifen_m: number, ueber_baugrube: boolean}>, anzahl: number, pfahl_laenge_summe_m: number}}
 *   null without terrace areas; lengths in m, levels in m rel. ±0,00
 */
export function baugrubeTerrasse({ ergebnis, bestand, terrassen }) {
  if (!ergebnis || !rasterGueltig(bestand) || !terrassen.length) return null;
  const p = ergebnis.parameter, s = ergebnis.sohle;
  const tb = Math.tan((p.boeschung_grad * Math.PI) / 180);
  const linien = terrassenKanten(terrassen, ergebnis.box).map((l) => ({ ...l, laenge_m: r2(Math.hypot(l.b.x - l.a.x, l.b.z - l.a.z)) }));
  /** @type {Array<{x: number, z: number, laenge_m: number, uk_streifen_m: number, ueber_baugrube: boolean}>} */
  const pfaehle = [];
  for (const l of linien) {
    const n = Math.max(1, Math.ceil(l.laenge_m / p.terr_pfahl_abstand_m - 1e-9));
    for (let i = 0; i <= n; i += 1) {
      const x = l.a.x + ((l.b.x - l.a.x) * i) / n, z = l.a.z + ((l.b.z - l.a.z) * i) / n;
      if (pfaehle.some((q) => Math.hypot(q.x - x, q.z - z) < 0.01)) continue; // corner shared by two lines
      const d = Math.hypot(Math.max(s.x0 - x, x - s.x1, 0), Math.max(s.z0 - z, z - s.z1, 0));
      const grubenFlaeche = ergebnis.sohle_m + d * tb, gok = hoeheBei(bestand, { x, z });
      const boden = Math.min(grubenFlaeche, gok);   // undisturbed ground below the pile
      const uk = l.ok_m - p.terr_frosttiefe_m;
      pfaehle.push({ x: r2(x), z: r2(z), laenge_m: r2(Math.max(0, uk - boden) + p.pfahl_einbindung_m), uk_streifen_m: r2(uk), ueber_baugrube: grubenFlaeche < gok });
    }
  }
  return {
    linien, streifen_m: r2(linien.reduce((a, l) => a + l.laenge_m, 0)), pfaehle, anzahl: pfaehle.length,
    pfahl_laenge_summe_m: r2(pfaehle.reduce((a, q) => a + q.laenge_m, 0)),
  };
}

/**
 * Why a building pit cannot be computed from a model: no model, no footprint, no basement, no existing ground.
 * @typedef {"kein_modell"|"kein_umriss"|"kein_keller"|"kein_gelaende"} BaugrubeGrund
 */

/**
 * The building pit of a stored building model — THE one way from a model to the pit, shared by the tab "Baugrube"
 * (BaugrubePanel), the terrain study "Gelände 3D" (TerrainView3D) and the MCP tool baugrube_berechnen, so the three never differ.
 * Inputs as the BIM studio reads them: footprint footprintM (model m), basement level = OKFF of the lowest basement (elevationOf),
 * existing / new ground from gelaendeEbenen (survey raster, heights per corner, sandbox) placed with the site position of the model
 * origin (startLageSite, the rule of BitBimStudio 108-10: a raster stored without `bezug` sits at that point).
 * @param {{modell: any, complexData?: any, parameter?: any}} a modell = BimModel record (or null); complexData = BuildingComplex record
 *   (designated_areas, buildings, site_parcel; may be null); parameter = assumptions (default: the model's baugrube_layer)
 * @returns {{ergebnis: ReturnType<typeof baugrubeBerechnen>, grund: BaugrubeGrund|null, ebenen: ReturnType<typeof gelaendeEbenen>|null,
 *   okffKeller_m: number|null, untergeschosse: number, umriss: PktXZ[], terrasse: ReturnType<typeof baugrubeTerrasse>}} ergebnis null exactly
 *   when grund is set; terrasse = piles under the terrace areas of the exposé surroundings (null without terrace)
 */
export function baugrubeAusModell({ modell, complexData = null, parameter = undefined }) {
  const umriss = Array.isArray(modell?.footprintM) ? modell.footprintM : [];
  const untergeschosse = Math.round(Number(modell?.untergeschosse) || 0);
  const leer = (/** @type {BaugrubeGrund} */ grund, /** @type {any} */ ebenen = null, /** @type {number|null} */ okff = null) =>
    ({ ergebnis: null, grund, ebenen, okffKeller_m: okff, untergeschosse, umriss, terrasse: null });
  if (!modell) return leer("kein_modell");
  if (umriss.length < 3) return leer("kein_umriss");
  if (untergeschosse < 1) return leer("kein_keller");
  const okffKeller_m = elevationOf(-untergeschosse, modell.geschosse);
  const drawn = (complexData?.designated_areas || []).find((/** @type {any} */ a) => Array.isArray(a?.points) && a.points.length >= 3 && (a.type ?? "footprint") === "footprint");
  const l = startLageSite({ footprintLageM: modell.footprintLageM || null, footprintFlaechePx: drawn ? drawn.points : null, buildings: complexData?.buildings || null, parcel: complexData?.site_parcel || null });
  const ebenen = gelaendeEbenen({ massing: modell.massing_layer ?? null, umriss, lageSite: { x: l.x, y: l.y }, punkte: modell.gelaende_layer ?? null });
  const ergebnis = baugrubeBerechnen({ umriss, okffKeller_m, bestand: ebenen.bestand, neu: ebenen.neu, parameter: parameter === undefined ? modell.baugrube_layer ?? null : parameter });
  if (!ergebnis) return leer("kein_gelaende", ebenen, okffKeller_m);
  const terrasse = baugrubeTerrasse({ ergebnis, bestand: /** @type {Gelaende} */ (ebenen.bestand), terrassen: terrassenAusModell(modell) });
  return { ergebnis, grund: null, ebenen, okffKeller_m, untergeschosse, umriss, terrasse };
}
