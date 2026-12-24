// Plan 2030 A3 — generative variant spaces: per strategy not one variant but a parameter grid, then the Pareto front over
// the target figures. The machine computes and explains; nothing is chosen automatically.
//
// In:  the base variants of erzeugeVarianten (one per strategy) plus the inputs of that call (plot, parking key, limits),
//      storey height (m). Out: every grid variant with its figures, the Pareto front and a sentence per front variant why
//      it is on the front.
// Grid [ASSUMED office rule]: flat blocks vary the site coverage (GRZ target × 0.7 … 1.3 gives the storeys, the footprint is then
// BGF / storeys; equal bodies count once), houses vary the proportion (1.0 … 1.8) and the storeys (project ± 1); every variant
// also at efficiency −0.05 / ±0 / +0.05.
// Targets: life-cycle costs and CO₂ per m² living area (A1/A2), compactness A/V, facade per dwelling (daylight proxy,
// as variantenBewertung), living area / BGF. Variants with a failed compliance rule (GFZ, GRZ, storeys) stay listed but
// are not on the front. Pure, node-testable.

import { checkCompliance } from "@designer/lib/compliance";
import { grundrissFuerVariante } from "@designer/lib/generativeVarianten";
import { lebenszykluskosten } from "@designer/lib/lebenszykluskosten";
import { aussenraum, kennwerteAussen, raster as gitter, strassenQuellen, umfeld } from "@designer/lib/aussenraum";
import { gwpVariante } from "@core/lib/bauteil/oekobilanz.js";

/** Target figures: key, label, unit, direction. Labels double as i18n keys. */
export const RAUM_ZIELE = Object.freeze([
  { key: "lcc", label: "Lebenszykluskosten", einheit: "€/m² WF", richtung: "niedrig" },
  { key: "co2", label: "CO₂", einheit: "kg/m² WF", richtung: "niedrig" },
  { key: "av", label: "A/V", einheit: "1/m", richtung: "niedrig" },
  { key: "fassadeJeWe", label: "Fassade je WE", einheit: "m", richtung: "hoch" },
  { key: "effizienz", label: "Wohnfläche/BGF", einheit: "–", richtung: "hoch" },
]);

/** Extra targets of the open area (Plan 2030 D4), only used when the figures were computed (variantenAussenraum). */
export const ZIELE_AUSSEN = Object.freeze([
  { key: "laermAnteil", label: "Freifläche bis 55 dB(A)", einheit: "%", richtung: "hoch" },
  { key: "sonneAnteil", label: "Freifläche ab 2 h Sonne", einheit: "%", richtung: "hoch" },
]);

/**
 * Adds the outdoor figures to every variant. The plot is a square of the plot area with the building in its middle [ASSUMED: the variants
 * carry no position]; equal footprints and heights are computed once.
 * @param {any[]} raster variantenRaster result
 * @param {{siteArea: number, storeyHeight_m: number, lat: number, nordwinkel?: number, strassen?: any[], nachbarn?: any[], dtv?: Record<string, number>}} e
 *   siteArea m²; strassen {pts, kind} and nachbarn {fp, h} in metres round the location
 * @returns {any[]} copies with werte.laermAnteil / werte.sonneAnteil in percent (null without road data)
 */
export function variantenAussenraum(raster, { siteArea, storeyHeight_m, lat, nordwinkel = 0, strassen = [], nachbarn = [], dtv = {} }) {
  const a = Math.sqrt(siteArea) / 2;
  const { punkte } = gitter([{ x: -a, z: -a }, { x: a, z: -a }, { x: a, z: a }, { x: -a, z: a }], 14);
  const um = umfeld({ punkte, lat, nordwinkel, nachbarn, quellen: strassenQuellen(strassen, { mitte: { x: 0, z: 0 }, dtv }) });
  const fertig = new Map();
  return raster.map((v) => {
    const key = [v.form, v.seiten, v.footprint, v.floors].join("|");
    if (!fertig.has(key)) fertig.set(key, kennwerteAussen(aussenraum(um, [{ fp: grundrissFuerVariante(v), h: v.floors * storeyHeight_m }])));
    const k = fertig.get(key);
    return { ...v, werte: { ...v.werte, laermAnteil: k.laermAnteil, sonneAnteil: k.sonneAnteil } };
  });
}

export const GRZ_FAKTOREN = Object.freeze([0.7, 0.85, 1, 1.15, 1.3]);
export const SEITEN_EFH = Object.freeze([1.0, 1.2, 1.4, 1.6, 1.8]);
export const EFFIZIENZ_SCHRITTE = Object.freeze([-0.05, 0, 0.05]);

const umfang = (p) => p.reduce((s, q, i) => s + Math.hypot(p[(i + 1) % p.length].x - q.x, p[(i + 1) % p.length].z - q.z), 0);

/**
 * Figures of one grid variant.
 * @param {any} v variant with footprint (m²), floors, bgf (m²), units, form, seiten
 * @param {number} wohnflaeche m² @param {number} h storey height m @param {string|null} aufbauId hull build-up of the project
 */
function kennwerte(v, wohnflaeche, h, aufbauId) {
  const P = umfang(grundrissFuerVariante(v));
  const H = v.floors * h;
  const wand = P * H;
  const lcc = lebenszykluskosten({ bgf_m2: v.bgf, wohnflaeche_m2: wohnflaeche, huelle_m2: wand + 2 * v.footprint });
  const co2 = gwpVariante({ bgf_m2: v.bgf, aussenwand_m2: wand, wohnflaeche_m2: wohnflaeche, aufbauId });
  const r = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;
  return {
    lcc: lcc?.lcc_je_m2_wf ?? null, co2: co2?.je_m2_wf ?? null, av: r((wand + 2 * v.footprint) / (v.footprint * H), 3),
    fassadeJeWe: v.units > 0 ? r((P * v.floors) / v.units, 1) : null, effizienz: r(wohnflaeche / v.bgf, 3),
  };
}

/**
 * The grid of all strategies.
 * @param {any[]} basis erzeugeVarianten result
 * @param {{siteArea: number, parkKey: number, gfzLimit: number, grzLimit: number|null, maxFloors: number, efficiency: number, storeyHeight_m?: number, aufbauId?: string|null}} p aufbauId = hull build-up of the project (null = standard wall)
 * @returns {any[]} variants with id, parameter text, `efficiency` they were computed with, figures `werte`, `zulaessig`
 */
export function variantenRaster(basis, { siteArea, parkKey, gfzLimit, grzLimit, maxFloors, efficiency, storeyHeight_m = 3, aufbauId = null }) {
  const out = [];
  const gesehen = new Set();
  const deckel = Number(maxFloors) >= 1 ? Math.floor(Number(maxFloors)) : Infinity;
  const h = Number(storeyHeight_m) > 0 ? Number(storeyHeight_m) : 3;
  for (const b of Array.isArray(basis) ? basis : []) {
    const wohnflaeche = b.bgf * efficiency; // living area of the strategy (the mix stays)
    if (!(wohnflaeche > 0)) continue; // no living area entered yet: nothing to compare
    for (const de of EFFIZIENZ_SCHRITTE) {
      const eff = Math.round(Math.min(0.95, Math.max(0.5, efficiency + de)) * 1e4) / 1e4;
      const bgf = wohnflaeche / eff;
      const formen = b.haus
        ? SEITEN_EFH.flatMap((seiten) => [b.floors - 1, b.floors, b.floors + 1].filter((f) => f >= 1 && f <= deckel)
          .map((floors) => ({ seiten, floors, footprint: Math.max(1, Math.round(bgf / floors)), text: `${seiten.toFixed(1).replace(".", ",")} : 1, ${floors} G.` })))
        : GRZ_FAKTOREN.map((f) => {
          const floors = Math.min(deckel, Math.max(1, Math.ceil(bgf / Math.max(50, Math.round(b.grz * f * siteArea)))));
          // the footprint follows the BGF: the body that is checked, priced and taken over is one and the same
          const footprint = Math.max(1, Math.round(bgf / floors));
          return { seiten: b.seiten, floors, footprint, text: `GRZ ${siteArea > 0 ? (footprint / siteArea).toFixed(2).replace(".", ",") : "–"}` };
        });
      for (const fm of formen) {
        // several GRZ targets can end in the same body (whole storeys, storey cap): one row
        const id = `${b.key}|${fm.seiten ?? ""}|${fm.footprint}|${fm.floors}|${eff.toFixed(2)}`;
        if (gesehen.has(id)) continue;
        gesehen.add(id);
        const v = { ...b, ...fm, bgf, efficiency: eff };
        v.check = checkCompliance({ siteArea, footprint: v.footprint, bgf, floors: v.floors, units: b.units,
          parkingProvided: Math.ceil(b.units * parkKey), parkKey, gfzLimit, grzLimit, maxFloors: Number.isFinite(deckel) ? deckel : undefined, mixRows: [] });
        out.push({ ...v, id, parameter: `${fm.text}, Effizienz ${eff.toFixed(2).replace(".", ",")}`,
          werte: kennwerte(v, wohnflaeche, h, aufbauId), zulaessig: !(v.check.fails > 0) });
      }
    }
  }
  return out;
}

/** a dominates b: at least as good in every target, better in one. */
function dominiert(a, b, ziele) {
  let besser = false;
  for (const z of ziele) {
    const x = a.werte[z.key], y = b.werte[z.key];
    if (x == null || y == null) return false;
    const gut = z.richtung === "hoch" ? x - y : y - x;
    if (gut < -1e-9) return false;
    if (gut > 1e-9) besser = true;
  }
  return besser;
}

/**
 * Pareto front of the admissible variants, each with the reason it is there: the targets in which it is the best of the
 * front, else that no other variant beats it in every target.
 * @param {any[]} raster variantenRaster result
 * @param {ReadonlyArray<{key: string, label: string, einheit: string, richtung: string}>} [ziele] targets that count
 * @returns {Array<any & {spitze: string[], warum: string}>} front; spitze = labels of the targets where it leads (i18n keys), sorted by life-cycle costs
 */
export function paretoFront(raster, ziele = RAUM_ZIELE) {
  const kand = (raster || []).filter((v) => v.zulaessig);
  const front = kand.filter((v) => !kand.some((w) => w !== v && dominiert(w, v, ziele)));
  const best = Object.fromEntries(ziele.map((z) => {
    const ws = front.map((v) => v.werte[z.key]).filter((x) => x != null);
    return [z.key, z.richtung === "hoch" ? Math.max(...ws) : Math.min(...ws)];
  }));
  return front.map((v) => {
    const spitze = ziele.filter((z) => v.werte[z.key] != null && Math.abs(v.werte[z.key] - best[z.key]) < 1e-9).map((z) => z.label);
    const warum = spitze.length ? `beste der Front bei ${spitze.join(", ")}` : "keine andere zulässige Variante ist in allen Zielgrößen besser";
    return { ...v, spitze, warum };
  }).sort((a, b) => (a.werte.lcc ?? Infinity) - (b.werte.lcc ?? Infinity));
}
