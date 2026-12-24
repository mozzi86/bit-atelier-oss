// Roof use of the building model: green roof area and PV power, as the plan set's isometric sheet draws them (10x plan V2,
// 12.12.2026). No own inputs — the two existing sources are read, so the sheet never shows another roof than the planners:
//   - green roof: entwaesserung_layer.nutzung.flaechen, the surfaces of kind "gruendach…" (drainage planner, regenwassernutzung.js)
//   - PV:         BuildingComplex.energy_systems of type "Photovoltaik" (energy planner), capacity_kw = kWp
// The PV module area follows from the same rule of thumb as the sustainability sheet (nachhaltigkeitskonzept PV_ANNAHMEN.kwpJeM2).
//
// In:  entwaesserung layer, energy systems, roof area. Out: dachBelegungAus(), dachFlaecheM2(), MODUL. Pure.
import { PV_ANNAHMEN } from "./nachhaltigkeitskonzept.js";

/** One PV module as drawn, metres (portrait 1.13 × 1.72 m, ≈ 1.95 m², ≈ 0.4 kWp) [ASSUMED: usual 2026 module]. */
export const MODUL = Object.freeze({ breite_m: 1.13, laenge_m: 1.72 });

const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Green roof and PV on the roof.
 * @param {{entwaesserung?: any, energySystems?: any[], dachFlaeche_m2?: number}} e dachFlaeche_m2 = roof area in m² (plan area of
 *   a flat roof, sum of the faces of a pitched roof)
 * @returns {{gruen_m2: number, gruenAnteil: number, pv_kwp: number, pv_m2: number, module: number, ueberbelegt: boolean}}
 *   gruenAnteil 0…1 of the roof area; module = number of modules for pv_kwp; ueberbelegt = the PV area needs more than the roof has
 */
export function dachBelegungAus({ entwaesserung = null, energySystems = [], dachFlaeche_m2 = 0 } = {}) {
  const flaechen = Array.isArray(entwaesserung?.nutzung?.flaechen) ? entwaesserung.nutzung.flaechen : [];
  const gruen_m2 = flaechen.filter((f) => /^gruendach/.test(String(f?.art || ""))).reduce((s, f) => s + num(f.m2), 0);
  const pv_kwp = (Array.isArray(energySystems) ? energySystems : []).filter((s) => /photovolt/i.test(String(s?.type || ""))).reduce((s, x) => s + num(x.capacity_kw), 0);
  const pv_m2 = pv_kwp > 0 ? pv_kwp / PV_ANNAHMEN.kwpJeM2 : 0;
  const A = num(dachFlaeche_m2);
  return {
    gruen_m2,
    gruenAnteil: A > 0 ? Math.min(1, gruen_m2 / A) : 0,
    pv_kwp,
    pv_m2,
    module: pv_m2 > 0 ? Math.ceil(pv_m2 / (MODUL.breite_m * MODUL.laenge_m)) : 0,
    ueberbelegt: A > 0 && pv_m2 > A,
  };
}

/**
 * Roof area of the model in m²: plan area of the footprint for a flat roof, else the sum of the roof faces (gables excluded).
 * @param {any} model built model (footprint in m)
 * @param {any} dach global roof (dachGeometrie) or null
 * @returns {number} m²
 */
export function dachFlaecheM2(model, dach) {
  const fp = Array.isArray(model?.footprint) ? model.footprint : [];
  if (!dach || !dach.ok || dach.form === "flach") {
    let a = 0;
    for (let i = 0; i < fp.length; i += 1) { const p = fp[i], q = fp[(i + 1) % fp.length]; a += p.x * q.z - q.x * p.z; }
    return Math.abs(a) / 2;
  }
  let summe = 0;
  for (const f of dach.flaechen || []) {
    if (f.art === "giebel") continue;
    const p = f.punkte3d;
    // area of a planar polygon in 3D: half the length of the summed cross products (fan from the first corner)
    let cx = 0, cy = 0, cz = 0;
    for (let i = 1; i + 1 < p.length; i += 1) {
      const u = { x: p[i].x - p[0].x, y: p[i].y - p[0].y, z: p[i].z - p[0].z }, v = { x: p[i + 1].x - p[0].x, y: p[i + 1].y - p[0].y, z: p[i + 1].z - p[0].z };
      cx += u.y * v.z - u.z * v.y; cy += u.z * v.x - u.x * v.z; cz += u.x * v.y - u.y * v.x;
    }
    summe += Math.hypot(cx, cy, cz) / 2;
  }
  return summe;
}
