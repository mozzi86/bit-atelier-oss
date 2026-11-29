// Bodies of the site planning (Baufeld-Planung) vs the massing studio — one comparison both tabs show.
//
// In:  BuildingComplex.buildings[] (canvas units + floors), site_parcel (scale), the main body of the building
//      model (footprint area m², storeys; BimModel via useBuildingProgram) and BuildingComplex.designated_areas.
// Out: BGF on both sides, the block that matches the main body, the blocks the massing BGF does not contain, and
//      the polygon areas per role (building envelope "baufeld" vs body footprint "footprint").
//
// Background (fix/projekt-daten-sync, issue 2): Baufeld-Planung sums every block (footprint × floors), the massing
// studio's BGF tile is the main body of the building model only. The two stores are independent (only the
// footprint area and the first block's position flow one way), so a second block (garage, carport, annex) made the
// numbers differ without any hint. Nothing is synced silently: which store leads is a planning decision.

import { pxAreaToM2, polygonAreaM2 } from "@core/lib/geo";

/**
 * @typedef {{id: string, grundM2: number, geschosse: number, bgfM2: number}} BlockKennwert
 *   footprint (m², rounded), storeys, BGF = footprint × storeys (m², rounded)
 */

/**
 * Key figures of the stored blocks.
 * @param {any[]} buildings BuildingComplex.buildings (canvas units)
 * @param {any} parcel site_parcel (scale m_per_px)
 * @returns {Array<BlockKennwert & {_grund: number}>} with the unrounded footprint `_grund` (m²) for exact sums
 */
export function blockKennwerte(buildings, parcel) {
  return (Array.isArray(buildings) ? buildings : []).map((b, i) => {
    const grund = pxAreaToM2((Number(b?.width) || 0) * (Number(b?.height) || 0), parcel);
    const geschosse = Math.max(1, Math.round(Number(b?.floors) || 1));
    return { id: String(b?.id ?? `block-${i + 1}`), grundM2: Math.round(grund), geschosse, bgfM2: Math.round(grund * geschosse), _grund: grund };
  });
}

/** Relative tolerance for "this block is the main body" (footprint area), [ASSUMED] 5 %. */
export const HAUPTKOERPER_TOLERANZ = 0.05;

/**
 * Compares the blocks of the site planning with the main body of the massing studio / building model.
 * @param {{buildings: any[], parcel: any, hauptFootprintM2: number, hauptGeschosse: number}} q
 *   blocks, parcel, main body footprint (m²) and storeys of the building model
 * @returns {{
 *   baufeld: {anzahl: number, bgfM2: number}, massing: {bgfM2: number},
 *   hauptBlockId: string|null, weitere: BlockKennwert[], abweichend: boolean, differenzM2: number
 * }} BGF in m² (rounded); `weitere` = blocks not matched to the main body; differenzM2 = Baufeld − Massing
 */
export function baukoerperAbgleich({ buildings, parcel, hauptFootprintM2, hauptGeschosse }) {
  const roh = blockKennwerte(buildings, parcel);
  const fp = Number(hauptFootprintM2) || 0;
  const gs = Math.max(0, Math.round(Number(hauptGeschosse) || 0));
  const massingExakt = fp * gs;
  const baufeldExakt = roh.reduce((s, b) => s + b._grund * b.geschosse, 0);
  const massingBgf = Math.round(massingExakt);
  const baufeldBgf = Math.round(baufeldExakt);
  const bloecke = roh.map(({ _grund, ...b }) => b);
  const grundVon = new Map(roh.map((b) => [b.id, b._grund]));
  const leer = { baufeld: { anzahl: bloecke.length, bgfM2: baufeldBgf }, massing: { bgfM2: massingBgf }, hauptBlockId: null, weitere: [], abweichend: false, differenzM2: 0 };
  if (!bloecke.length || fp <= 0 || gs <= 0) return leer;
  // the block whose footprint is closest to the main body (within the tolerance)
  let haupt = null;
  for (const b of bloecke) {
    const rel = Math.abs((grundVon.get(b.id) ?? b.grundM2) - fp) / fp;
    if (rel <= HAUPTKOERPER_TOLERANZ && (!haupt || rel < Math.abs((grundVon.get(haupt.id) ?? haupt.grundM2) - fp) / fp)) haupt = b;
  }
  const weitere = bloecke.filter((b) => b !== haupt);
  const differenzM2 = baufeldBgf - massingBgf;
  // 1 m² tolerance on the unrounded sums (canvas rounding of a block is ~0.01 unit)
  const abweichend = weitere.length > 0 || !haupt || haupt.geschosse !== gs || Math.abs(baufeldExakt - massingExakt) >= 1;
  return { ...leer, hauptBlockId: haupt ? haupt.id : null, weitere, abweichend, differenzM2 };
}

/**
 * Polygon areas of the site planning per role.
 * @param {any[]} areas BuildingComplex.designated_areas
 * @param {any} parcel site_parcel (scale)
 * @returns {{baufeld: number, footprint: number, sonstige: number}} m² (rounded per polygon)
 */
export function polygonFlaechenJeTyp(areas, parcel) {
  const out = { baufeld: 0, footprint: 0, sonstige: 0 };
  for (const a of Array.isArray(areas) ? areas : []) {
    if (!Array.isArray(a?.points) || a.points.length < 3) continue;
    const m2 = polygonAreaM2(a.points, parcel);
    if (a.type === "baufeld") out.baufeld += m2;
    else if (a.type === "footprint") out.footprint += m2;
    else out.sonstige += m2;
  }
  return out;
}
