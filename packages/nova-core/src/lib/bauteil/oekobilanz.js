// Plan 2030 A2 — global warming potential (GWP, kg CO₂e) of build-ups and variants from the component catalogue.
//
// In:  layers of a build-up (WALL_COMPOSITES skins: material id + thickness in mm) and areas of a variant (m²).
// Out: kg CO₂e per m² component and per m² living area, modules A1–A3 (production) + C3–C4 (end of life).
//
// Source: [ASSUMED] orders of magnitude after ÖKOBAUDAT generic data sets (Bundesministerium, licence CC BY-ND /
// free use with attribution — licence question of the plan § 6 open). Values are per kg material, so thickness and
// density of the catalogue (materialien.js `dichte`, kg/m³) do the rest. Way to proven values: import the
// ÖKOBAUDAT data set per material (UUID) and replace this table; the API stays the same.
// Planning figure only — no DGNB/QNG life-cycle assessment. Pure, node-testable.

import { materialById } from "./materialien.js";
import { aufbauById, WALL_COMPOSITES } from "./aufbauten.js";

/**
 * kg CO₂e per kg material, A1–A3 and C3–C4 [ASSUMED ÖKOBAUDAT order of magnitude]. Timber A1–A3 without biogenic
 * storage (conservative: the stored carbon is released again in C3).
 */
export const GWP_JE_KG = Object.freeze({
  beton: { a1a3: 0.13, c3c4: 0.01 }, ks: { a1a3: 0.12, c3c4: 0.01 }, klinker: { a1a3: 0.25, c3c4: 0.01 },
  hlz: { a1a3: 0.21, c3c4: 0.01 }, porenbeton: { a1a3: 0.38, c3c4: 0.01 },
  mw035: { a1a3: 1.3, c3c4: 0.03 }, mw040: { a1a3: 1.3, c3c4: 0.03 }, eps032: { a1a3: 3.3, c3c4: 2.9 },
  xps: { a1a3: 3.5, c3c4: 3.0 }, pur: { a1a3: 4.2, c3c4: 2.5 }, holzfaser: { a1a3: 0.6, c3c4: 0.05 },
  zellulose: { a1a3: 0.2, c3c4: 0.05 }, gk: { a1a3: 0.25, c3c4: 0.02 }, osb: { a1a3: 0.35, c3c4: 0.05 },
  holz: { a1a3: 0.12, c3c4: 0.05 }, gipsputz: { a1a3: 0.15, c3c4: 0.01 }, kalkzementputz: { a1a3: 0.2, c3c4: 0.01 },
  lehmputz: { a1a3: 0.03, c3c4: 0.01 }, dampfbremse: { a1a3: 2.5, c3c4: 3.0 }, bitumenbahn: { a1a3: 0.9, c3c4: 3.0 },
});

/** Fallback per m² BGF for what the wall build-up does not cover (slabs, roof, foundation, finishes) [ASSUMED], kg CO₂e/m². */
export const GWP_REST_JE_M2_BGF = 230;

/** Default wall build-up when a variant names none (the catalogue's cavity wall). */
export const GWP_STANDARD_AUFBAU = "cavity";

/**
 * GWP of one build-up per m² component area.
 * @param {Array<{material?: string, thickness?: number}>} schichten layers, thickness in mm
 * @returns {{a1a3: number, c3c4: number, gesamt: number, ohneWert: string[]}} kg CO₂e/m²; ohneWert = material ids (or layer names) without a factor or density
 */
export function gwpAufbau(schichten) {
  let a1a3 = 0, c3c4 = 0;
  const ohneWert = [];
  for (const s of Array.isArray(schichten) ? schichten : []) {
    const id = String(s?.material || "");
    const m = materialById(id);
    if (m?.kategorie === "Luft") continue;
    const f = GWP_JE_KG[id];
    const masse = (Number(s?.thickness) || 0) / 1000 * (Number(m?.dichte) || 0); // kg/m²
    if (!f || !(masse > 0)) { if (Number(s?.thickness) > 0) ohneWert.push(id || String(/** @type {any} */ (s).name || "?")); continue; }
    a1a3 += masse * f.a1a3;
    c3c4 += masse * f.c3c4;
  }
  const r = (v) => Math.round(v * 10) / 10;
  return { a1a3: r(a1a3), c3c4: r(c3c4), gesamt: r(a1a3 + c3c4), ohneWert };
}

/**
 * GWP per build-up of the catalogue, for the table in the evaluation (kg CO₂e/m² wall).
 * @returns {Array<{id: string, name: string, gesamt: number}>}
 */
export function gwpJeAufbau() {
  return WALL_COMPOSITES.map((a) => ({ id: a.id, name: a.name, gesamt: gwpAufbau(a.skins).gesamt }));
}

/**
 * The build-up the outer walls of a variant are computed with: the one named (project build-ups included), else the standard build-up.
 * @param {string|null|undefined} aufbauId
 * @returns {{id: string, name: string, gesamt: number, standard: boolean, ohneWert: string[]}} gesamt kg CO₂e/m² wall; standard = no or an
 *   unknown build-up named; ohneWert = names of layers without a factor (they are missing in the value)
 */
export function gwpWandaufbau(aufbauId) {
  const eigen = aufbauById(aufbauId);
  const a = /** @type {any} */ (eigen?.skins?.length ? eigen : WALL_COMPOSITES.find((c) => c.id === GWP_STANDARD_AUFBAU));
  const g = gwpAufbau(a.skins);
  return { id: a.id, name: a.name, gesamt: g.gesamt, standard: a !== eigen, ohneWert: [...new Set(g.ohneWert)].map((id) => materialById(id)?.name || id) };
}

/**
 * GWP of a variant: outer walls with the chosen build-up, the rest per m² BGF.
 * @param {{bgf_m2: number|null, aussenwand_m2: number|null, wohnflaeche_m2: number|null, aufbauId?: string|null}} v areas in m²
 * @returns {{gesamt_t: number, je_m2_wf: number, wand_kg_m2: number}|null} t CO₂e total, kg CO₂e per m² living area
 */
export function gwpVariante({ bgf_m2, aussenwand_m2, wohnflaeche_m2, aufbauId = null }) {
  const bgf = Number(bgf_m2), wand = Number(aussenwand_m2), wf = Number(wohnflaeche_m2);
  if (!(bgf > 0) || !(wand >= 0) || !(wf > 0)) return null;
  const wandKg = gwpWandaufbau(aufbauId).gesamt;
  const summe = wand * wandKg + bgf * GWP_REST_JE_M2_BGF;
  return { gesamt_t: Math.round(summe / 100) / 10, je_m2_wf: Math.round((summe / wf) * 10) / 10, wand_kg_m2: wandKg };
}
