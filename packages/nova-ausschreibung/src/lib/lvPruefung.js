// lvPruefung.js — check rules on the positions of one bill of quantities (LV). First rule: an OZ (Ordnungszahl) used more than once
// (typical case: the same number given out in several trades).
//
// Why it matters: the OZ is the address of a position — in offers, measurements, change orders and the billing. Within ONE trade a
// repeated OZ is a real fault (two positions, one address; a GAEB file of that trade would carry the OZ twice). Across trades the
// per-trade GAEB export (one X83 file per trade, LVTable.exportGaeb) still works, but a tender of the whole LV to one general
// contractor, the CSV list sorted by OZ and every reference by OZ alone become ambiguous. Both are therefore a warning (warn), never
// a block: renumbering is the planner's decision, and an LV in progress may carry provisional numbers (liability: we name it, the
// planner decides).
//
// In:  LVPosition records ({id, oz, trade, title}). Out: doppelteOz() → groups per OZ, sorted like the LV. Pure, no imports
//      (also loaded by the MCP server tools/mcp-fach.mjs by relative path).

/**
 * @typedef {object} OzGruppe
 * @property {string} oz the OZ as written (trimmed)
 * @property {number} anzahl positions with this OZ
 * @property {string[]} gewerke the trades carrying it, sorted
 * @property {boolean} gleichesGewerk true when one trade carries the OZ twice or more (the stronger fault)
 * @property {Array<{id: string|null, trade: string, title: string}>} positionen
 */

/**
 * Every OZ used by more than one position of the list. Positions without an OZ are not counted here.
 * @param {Array<{id?: any, oz?: any, trade?: any, title?: any, short_text?: any}>|null|undefined} positionen the LV of one project
 * @returns {OzGruppe[]} sorted by OZ (numeric parts as numbers)
 */
export function doppelteOz(positionen) {
  /** @type {Map<string, Array<{id: string|null, trade: string, title: string}>>} */
  const je = new Map();
  for (const p of positionen || []) {
    const oz = String(p?.oz ?? '').trim();
    if (!oz) continue;
    const liste = je.get(oz) || [];
    liste.push({ id: p.id == null ? null : String(p.id), trade: String(p.trade ?? '').trim(), title: String(p.title || p.short_text || '').trim() });
    je.set(oz, liste);
  }
  /** @type {OzGruppe[]} */
  const gruppen = [];
  for (const [oz, liste] of je) {
    if (liste.length < 2) continue;
    const gewerke = [...new Set(liste.map((q) => q.trade))].sort((a, b) => a.localeCompare(b, 'de'));
    gruppen.push({ oz, anzahl: liste.length, gewerke, gleichesGewerk: gewerke.length < liste.length, positionen: liste });
  }
  return gruppen.sort((a, b) => a.oz.localeCompare(b.oz, 'de', { numeric: true }));
}
