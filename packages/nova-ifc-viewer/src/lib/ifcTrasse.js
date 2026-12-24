// ifcTrasse.js — route axes and terrain out of an open IFC model (Plan 2030 D3). IFC 4.3 describes an axis twice, as curve geometry and as
// design parameters (IfcAlignmentHorizontal/VerticalSegment); the parameters are read, because only they carry radii and gradients.
//
// In:  web-ifc api + open model. Out: infrastrukturAusModell() → plain data; axes and `nachWelt` in m in the coordinates of the file (z up).
import * as WebIFC from "web-ifc";

const val = (/** @type {any} */ v) => (v && typeof v === "object" && "value" in v ? v.value : v);
const zahl = (/** @type {any} */ v) => { const n = Number(val(v)); return Number.isFinite(n) ? n : 0; };
/** Element classes whose triangles are terrain. */
const GELAENDE = ["IFCSITE", "IFCGEOGRAPHICELEMENT"];

/** Radians per angle unit of the file (IfcUnitAssignment; default radian). */
function winkelFaktor(/** @type {any} */ api, /** @type {number} */ m) {
  const l = api.GetLineIDsWithType(m, WebIFC.IFCCONVERSIONBASEDUNIT);
  for (let i = 0; i < l.size(); i += 1) {
    const u = api.GetLine(m, l.get(i));
    if (String(val(u?.UnitType)) === "PLANEANGLEUNIT" && u.ConversionFactor?.value) return zahl(api.GetLine(m, u.ConversionFactor.value)?.ValueComponent) || 1;
  }
  return 1;
}

/** Placement chain of a product as 2D motion + height. @returns {{x: number, y: number, z: number, w: number}} file units, rad */
function lageVon(/** @type {any} */ api, /** @type {number} */ m, /** @type {any} */ ref, tiefe = 0) {
  const pl = ref?.value && tiefe < 20 ? api.GetLine(m, ref.value) : null;
  if (!pl) return { x: 0, y: 0, z: 0, w: 0 };
  const eltern = lageVon(api, m, pl.PlacementRelTo, tiefe + 1);
  const ax = pl.RelativePlacement?.value ? api.GetLine(m, pl.RelativePlacement.value) : null;
  const o = (ax?.Location?.value ? api.GetLine(m, ax.Location.value)?.Coordinates : null) || [];
  const r = (ax?.RefDirection?.value ? api.GetLine(m, ax.RefDirection.value)?.DirectionRatios : null) || [1, 0];
  const c = Math.cos(eltern.w), s = Math.sin(eltern.w), x = zahl(o[0]), y = zahl(o[1]);
  return { x: eltern.x + c * x - s * y, y: eltern.y + s * x + c * y, z: eltern.z + zahl(o[2]), w: eltern.w + Math.atan2(zahl(r[1]), zahl(r[0])) };
}

/**
 * Axes and terrain elements of the model.
 * @param {any} api @param {number} modelID
 * @param {{laenge: number}} einheit m per file unit (einheitenAusModell)
 * @returns {{achsen: Array<import("@core/lib/plan/achsgeometrie.js").Achse>, gelaende: Array<{eid: number, name: string}>, nachWelt: number[]|null}|null}
 *   null when the file has neither; nachWelt = web-ifc coordination matrix (column-major, y up): shown point = matrix · file point
 */
export function infrastrukturAusModell(api, modelID, einheit) {
  const f = einheit.laenge, ids = (/** @type {string} */ typ) => {
    const code = /** @type {any} */ (WebIFC)[typ], v = code === undefined ? null : api.GetLineIDsWithType(modelID, code);
    return v ? Array.from({ length: v.size() }, (_, i) => /** @type {number} */ (v.get(i))) : [];
  };
  const achsIds = ids("IFCALIGNMENT");
  const gelaende = GELAENDE.flatMap(ids).map((eid) => ({ eid, name: String(val(api.GetLine(modelID, eid)?.Name) || "") }));
  if (!achsIds.length && !gelaende.length) return null;
  /** @type {Map<number, number[]>} */
  const nester = new Map();
  if (achsIds.length) for (const typ of ["IFCRELNESTS", "IFCRELAGGREGATES"]) for (const id of ids(typ)) {
    const r = api.GetLine(modelID, id), e = r?.RelatingObject?.value;
    if (e) nester.set(e, [...(nester.get(e) || []), ...(r.RelatedObjects || []).map((/** @type {any} */ o) => o.value)]);
  }
  const wf = achsIds.length ? winkelFaktor(api, modelID) : 1;
  const parameter = (/** @type {number} */ id) => (nester.get(id) || []).map((s) => api.GetLine(modelID, s)?.DesignParameters?.value).filter(Boolean).map((p) => api.GetLine(modelID, p));
  const typVon = (/** @type {number} */ id) => api.GetLineType(modelID, id);
  const achsen = achsIds.map((id) => {
    const zeile = api.GetLine(modelID, id), pl = lageVon(api, modelID, zeile.ObjectPlacement), c = Math.cos(pl.w), s = Math.sin(pl.w);
    const teile = nester.get(id) || [], von = (/** @type {number} */ typ) => teile.filter((t) => typVon(t) === typ).flatMap(parameter);
    return {
      name: String(val(zeile.Name) || `#${id}`),
      lage: von(WebIFC.IFCALIGNMENTHORIZONTAL).map((p) => {
        const o = api.GetLine(modelID, p.StartPoint.value).Coordinates, x = zahl(o[0]), y = zahl(o[1]);
        return { typ: String(val(p.PredefinedType)), x: (pl.x + c * x - s * y) * f, y: (pl.y + s * x + c * y) * f, richtung: zahl(p.StartDirection) * wf + pl.w,
          r0: zahl(p.StartRadiusOfCurvature) * f, r1: zahl(p.EndRadiusOfCurvature) * f, laenge: zahl(p.SegmentLength) * f };
      }).filter((e) => e.laenge > 0), // IFC 4.3 ends every axis with a segment of length 0
      hoehe: von(WebIFC.IFCALIGNMENTVERTICAL).map((p) => ({ typ: String(val(p.PredefinedType)), s: zahl(p.StartDistAlong) * f, laenge: zahl(p.HorizontalLength) * f,
        h: (zahl(p.StartHeight) + pl.z) * f, g0: zahl(p.StartGradient), g1: zahl(p.EndGradient) })).filter((e) => e.laenge > 0),
    };
  }).filter((a) => a.lage.length);
  return achsen.length || gelaende.length ? { achsen, gelaende, nachWelt: api.GetCoordinationMatrix ? Array.from(api.GetCoordinationMatrix(modelID)) : null } : null;
}

/**
 * Triangles of the terrain elements as a LandXML surface, back in file coordinates.
 * @param {{positions: Float32Array, index: Uint32Array, ranges: Array<{eid: number, start: number, count: number}>}} merged parseIfcModel(...).merged (m, y up)
 * @param {{eid: number, name: string}} g @param {number[]|null} nachWelt
 * @param {(p: {x: number, y: number, h: number}) => {e: number, n: number, h: number}} abbild file point (m, z up) → output
 * @returns {import("@core/lib/plan/landXml.js").Flaeche|null} null without geometry
 */
export function gelaendeFlaeche(merged, g, nachWelt, abbild) {
  const v = nachWelt ? [nachWelt[12], nachWelt[13], nachWelt[14]] : [0, 0, 0];
  /** @type {Map<string, number>} */
  const nr = new Map();
  const punkte = [], dreiecke = [];
  for (const r of merged.ranges) {
    if (r.eid !== g.eid) continue;
    for (let i = r.start; i < r.start + r.count; i += 3) {
      const d = /** @type {[number, number, number]} */ ([0, 1, 2].map((k) => {
        const o = merged.index[i + k] * 3, w = [merged.positions[o] - v[0], merged.positions[o + 1] - v[1], merged.positions[o + 2] - v[2]];
        const key = w.map((q) => q.toFixed(4)).join("|");
        let n = nr.get(key);
        if (n === undefined) { n = punkte.length; nr.set(key, n); punkte.push(abbild({ x: w[0], y: 0 - w[2], h: w[1] })); }
        return n;
      }));
      if (d[0] !== d[1] && d[1] !== d[2] && d[0] !== d[2]) dreiecke.push(d);
    }
  }
  return dreiecke.length ? { name: g.name || `#${g.eid}`, beschreibung: "IFC", punkte, dreiecke, kanten: [] } : null;
}

/**
 * File point → grid coordinates of the model's IfcMapConversion (without one: unchanged).
 * @param {{art: string|null, ost: number|null, nord: number|null, hoehe: number|null, drehung_grad: number|null}|null} geo georefAusModell
 * @returns {(p: {x: number, y: number, h: number}) => {e: number, n: number, h: number}} m
 */
export function georefAbbild(geo) {
  if (geo?.art !== "mapconversion") return (p) => ({ e: p.x, n: p.y, h: p.h });
  const w = ((geo.drehung_grad || 0) * Math.PI) / 180, c = Math.cos(w), s = Math.sin(w);
  return (p) => ({ e: Number(geo.ost) + c * p.x - s * p.y, n: Number(geo.nord) + s * p.x + c * p.y, h: p.h + (geo.hoehe || 0) });
}

/**
 * An axis in grid coordinates.
 * @param {import("@core/lib/plan/achsgeometrie.js").Achse} a @param {Parameters<typeof georefAbbild>[0]} geo
 * @returns {import("@core/lib/plan/achsgeometrie.js").Achse}
 */
export function achseGeoreferenziert(a, geo) {
  const f = georefAbbild(geo), w = geo?.art === "mapconversion" ? ((geo.drehung_grad || 0) * Math.PI) / 180 : 0;
  return { ...a, lage: a.lage.map((e) => { const p = f({ x: e.x, y: e.y, h: 0 }); return { ...e, x: p.e, y: p.n, richtung: e.richtung + w }; }), hoehe: a.hoehe.map((h) => ({ ...h, h: f({ x: 0, y: 0, h: h.h }).h })) };
}

/**
 * Points of an axis in the scene of the viewer (m, y up); without gradient on height 0 of the file.
 * @param {Array<{x: number, y: number, h: number|null}>} punkte achsPunkte() @param {number[]|null} nachWelt
 * @returns {number[]} flat x, y, z
 */
export function achseInSzene(punkte, nachWelt) {
  const v = nachWelt ? [nachWelt[12], nachWelt[13], nachWelt[14]] : [0, 0, 0];
  return punkte.flatMap((p) => [p.x + v[0], (p.h ?? 0) + v[1], -p.y + v[2]]);
}
