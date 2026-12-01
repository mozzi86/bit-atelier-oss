// W-1118-12: room attribute underfloor heating yes/no (Fußbodenheizung) — the optional zone field `fussbodenheizung` (true | false;
// absent = not stated). Readers: the HVAC tab (Haustechnik: share of heated floor, flow temperature hint for the heat pump), the IFC
// export (property of the space) and the room inspector of the BIM studio. Nothing is derived silently: an absent field stays "not
// stated" and is counted as such.
//
// In:  zones (customZones: points in m, level, name, `fussbodenheizung`), optional net area per zone (m²).
// Out: hatFussbodenheizung, fussbodenheizungUebersicht (rooms, areas in m², share), FBH_VORLAUF_C.

/**
 * Design flow temperature of an underfloor heating, °C. [ASSUMED] 35 °C: usual design value of a low-temperature floor heating in a
 * new house (DIN EN 1264-3 leaves it to the design; radiators are designed for about 55 °C). Shown as a hint for the heat pump, not
 * used in any calculation.
 */
export const FBH_VORLAUF_C = 35;

/**
 * Underfloor heating of a zone: true, false, or null when not stated.
 * @param {any} z zone record
 * @returns {boolean|null}
 */
export function hatFussbodenheizung(z) {
  return z?.fussbodenheizung === true ? true : z?.fussbodenheizung === false ? false : null;
}

/** @param {Array<{x: number, z: number}>} p @returns {number} m² (shoelace, absolute) */
function flaeche(p) {
  let s = 0;
  for (let i = 0; i < p.length; i += 1) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.z - b.x * a.z; }
  return Math.abs(s) / 2;
}

/**
 * Summary of the underfloor heating over all zones.
 * @param {any[]} zonen customZones
 * @param {(z: any) => number} [netto] net area of a zone in m² (default: the polygon area)
 * @returns {{mit: number, ohne: number, offen: number, flaeche_mit_m2: number, flaeche_gesamt_m2: number, anteil: number}}
 *   counts of rooms with / without / not stated, areas in m² (2 decimals), share of the area with underfloor heating (0 … 1)
 */
export function fussbodenheizungUebersicht(zonen, netto) {
  const liste = (Array.isArray(zonen) ? zonen : []).filter((z) => Array.isArray(z?.points) && z.points.length >= 3);
  const fl = (/** @type {any} */ z) => Math.max(0, Number(netto ? netto(z) : flaeche(z.points)) || 0);
  let mit = 0, ohne = 0, offen = 0, aMit = 0, aGes = 0;
  for (const z of liste) {
    const f = fl(z), h = hatFussbodenheizung(z);
    aGes += f;
    if (h === true) { mit += 1; aMit += f; } else if (h === false) ohne += 1; else offen += 1;
  }
  const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  return { mit, ohne, offen, flaeche_mit_m2: r2(aMit), flaeche_gesamt_m2: r2(aGes), anteil: aGes > 0 ? aMit / aGes : 0 };
}
