// W-1118-27 (work plan 2.5): clear height ("lichte Höhe") per storey, also for the basement. Checked at the code first: the storey table
// (hoehen.js, 107-02) holds one storey height per storey, the hull slab thickness is ONE value for all hull slabs (huelle_decke_dicke_m),
// and a clear height existed only for the attic (124-12 lines 1,00/2,00 m under the roof, vollgeschoss.js). Nothing showed the clear
// height of a full storey, and it could not be entered. This module derives it from the same slabs the plan, section, 3D and IFC draw:
//
//   clear height = underside of the ceiling slab of the storey − top of its floor slab (OKFF)
//   (DIN 277:2021 "lichte Raumhöhe": finished floor to the underside of the ceiling; plaster and a suspended ceiling are not modelled)
//
// The floor is bodenLage() of oeffnungen.js (the floor slab = the slab of the storey below, a drawn slab there wins), the ceiling the hull
// slab carrying the storey's level (createBuildingModel: the slab of storey L lies on its ceiling, the base plate has the level below the
// lowest storey). Entering a clear height changes the STOREY HEIGHT by the difference — no new store field: the storey table stays the
// one truth, the slab thickness stays its own value.
//
// In:  model.storeys / model.slabs (createBuildingModel), the storey table, drawn slabs. Out: plain rows in m. Pure, no React.

import { geschosshoehe, deckenLage } from "./hoehen.js";
import { bodenLage } from "./oeffnungen.js";

const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;

/**
 * @typedef {object} LichteHoeheZeile  one storey
 * @property {number} level
 * @property {string} name
 * @property {number} geschosshoehe_m   storey height of the table, m
 * @property {number} okff_m            top of the floor slab (finished floor, build-up inside the slab [ASSUMED like bodenLage]), m relative to ±0,00
 * @property {number|null} deckeUK_m    underside of the ceiling slab, m; null = no ceiling slab (top storey under the roof)
 * @property {number|null} deckenDicke_m thickness of the ceiling slab, m
 * @property {number|null} lichte_m     clear height, m; null without a ceiling slab
 */

/**
 * Clear height of every storey, lowest first.
 * @param {{model: {storeys?: Array<{level: number, name?: string}>, slabs?: Array<any>, kniestock_m?: number|null}, geschosse?: import("./hoehen.js").Geschosse,
 *   gezeichnet?: Array<any>}} q model = built model (storeys, hull slabs; m); geschosse = storey table; gezeichnet = drawn slabs (customSlabs)
 * @returns {LichteHoeheZeile[]}
 */
export function lichteHoehenJeGeschoss({ model, geschosse = undefined, gezeichnet = [] }) {
  const storeys = (Array.isArray(model?.storeys) ? model.storeys : []).filter((s) => Number.isFinite(Number(s?.level)))
    .slice().sort((a, b) => Number(a.level) - Number(b.level));
  const slabs = Array.isArray(model?.slabs) ? model.slabs : [];
  const oben = storeys.length ? Number(storeys[storeys.length - 1].level) : 0;
  return storeys.map((s) => {
    const level = Math.round(Number(s.level));
    const boden = bodenLage(level, geschosse, { huelle: slabs, gezeichnet }).okff_m;
    // the top storey with a knee wall is the attic: its ceiling is the roof (clear heights there: 124-12 hoehenLinien.js)
    const dachgeschoss = level === oben && model?.kniestock_m != null;
    const decke = dachgeschoss ? null : slabs.find((x) => Math.round(Number(x?.level)) === level && !x?.kehlbalkenlage) || null;
    const lage = decke ? deckenLage(decke, geschosse, "huelle") : null;
    return {
      level, name: s.name || String(level), geschosshoehe_m: geschosshoehe(level, geschosse), okff_m: r3(boden),
      deckeUK_m: lage ? r3(lage.unterkante_m) : null, deckenDicke_m: lage ? r3(lage.dicke_m) : null,
      lichte_m: lage ? r3(lage.unterkante_m - boden) : null,
    };
  });
}

/**
 * The storey height that gives a wanted clear height: the present storey height plus the difference (slab thickness and floor
 * build-up stay as they are).
 * @param {LichteHoeheZeile} zeile the storey as it is now
 * @param {number} lichte_m wanted clear height, m (> 0)
 * @returns {number|null} new storey height, m; null when the storey has no clear height or the input is not a positive number
 */
export function geschosshoeheFuerLichteHoehe(zeile, lichte_m) {
  if (!zeile || zeile.lichte_m == null || !(Number(lichte_m) > 0)) return null;
  return r3(zeile.geschosshoehe_m + (Number(lichte_m) - zeile.lichte_m));
}
