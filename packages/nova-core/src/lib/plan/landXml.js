// landXml.js — LandXML 1.2 for the civil engineer (Plan 2030 D3): terrain as TIN with breaklines, route axes with gradient.
//
// Axis order in LandXML is NORTHING EASTING ELEVATION. All input points here are {e, n, h} in m (grid coordinates with a georeference,
// else local coordinates with n = plan "up"); nothing is rounded beyond 0,1 mm.
//
// In:  surfaces, axes, names. Out: rasterFlaeche(), epsgAus(), landXml() (XML text). Pure.
import { lagePunkt } from "./achsgeometrie.js";

/** @typedef {{e: number, n: number, h: number}} P */
/** @typedef {{name: string, beschreibung: string, punkte: P[], dreiecke: Array<[number, number, number]>, kanten: Array<{name: string, punkte: P[]}>}} Flaeche  dreiecke = indices from 0 */

const x = (/** @type {unknown} */ s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const z = (/** @type {number} */ v) => String(Math.round(v * 10000) / 10000);
const p2 = (/** @type {{e: number, n: number}} */ p) => `${z(p.n)} ${z(p.e)}`;
const p3 = (/** @type {P} */ p) => `${p2(p)} ${z(p.h)}`;

/**
 * A height raster as TIN.
 * @param {{nx: number, ny: number, zelle: number, x0: number, y0: number, h: number[]}} g raster in model metres (gelaende.js)
 * @param {{name: string, beschreibung: string, kanten?: Array<{name: string, punkte: Array<[number, number, number]>}>, abbild: (m: [number, number, number]) => P}} o
 *   abbild = model point [x, y up, z] in m → {e, n, h}
 * @returns {Flaeche}
 */
export function rasterFlaeche(g, { name, beschreibung, kanten = [], abbild }) {
  /** @type {Array<[number, number, number]>} */
  const dreiecke = [];
  for (let j = 0; j < g.ny - 1; j += 1) for (let i = 0; i < g.nx - 1; i += 1) {
    const a = j * g.nx + i, c = a + g.nx;
    dreiecke.push([a, c, a + 1], [a + 1, c, c + 1]);
  }
  return {
    name, beschreibung, dreiecke, punkte: g.h.map((h, k) => abbild([g.x0 + (k % g.nx) * g.zelle, h, g.y0 + Math.floor(k / g.nx) * g.zelle])),
    kanten: kanten.map((k) => ({ name: k.name, punkte: k.punkte.map(abbild) })),
  };
}

/** Horizontal geometry of an axis. @param {import("./achsgeometrie.js").Achse} a */
function lageXml(a) {
  return a.lage.map((e) => {
    const s = { e: e.x, n: e.y }, q = lagePunkt(e, e.laenge), end = { e: q.x, n: q.y };
    const k0 = e.r0 ? 1 / e.r0 : 0, k1 = e.r1 ? 1 / e.r1 : 0, rot = k0 + k1 > 0 ? "ccw" : "cw";
    if (!k0 && !k1) return `<Line length="${z(e.laenge)}"><Start>${p2(s)}</Start><End>${p2(end)}</End></Line>`;
    if (k0 === k1) {
      const m = { e: e.x - e.r0 * Math.sin(e.richtung), n: e.y + e.r0 * Math.cos(e.richtung) };
      return `<Curve rot="${rot}" crvType="arc" radius="${z(Math.abs(e.r0))}" length="${z(e.laenge)}"><Start>${p2(s)}</Start><Center>${p2(m)}</Center><End>${p2(end)}</End></Curve>`;
    }
    // PI of a spiral = where its two end tangents meet
    const d = Math.sin(q.richtung - e.richtung), t = d ? ((q.x - e.x) * Math.sin(q.richtung) - (q.y - e.y) * Math.cos(q.richtung)) / d : e.laenge / 2;
    const pi = { e: e.x + t * Math.cos(e.richtung), n: e.y + t * Math.sin(e.richtung) };
    const r = (/** @type {number} */ v) => (v ? z(Math.abs(v)) : "INF");
    return `<Spiral length="${z(e.laenge)}" radiusStart="${r(e.r0)}" radiusEnd="${r(e.r1)}" rot="${rot}" spiType="clothoid"><Start>${p2(s)}</Start><PI>${p2(pi)}</PI><End>${p2(end)}</End></Spiral>`;
  }).join("");
}

/** Gradient line: tangent points and vertical curves. @param {import("./achsgeometrie.js").Achse} a */
function hoeheXml(a) {
  if (!a.hoehe.length) return "";
  const gerade = (/** @type {any} */ h) => !h || Math.abs(h.g1 - h.g0) < 1e-9;
  const teile = [`<PVI>${z(a.hoehe[0].s)} ${z(a.hoehe[0].h)}</PVI>`];
  a.hoehe.forEach((h, i) => {
    if (!gerade(h)) {
      // vertex of the curve = intersection of its tangents; for a parabola the middle, for an arc computed
      const s0 = Math.sin(Math.atan(h.g0)), s1 = Math.sin(Math.atan(h.g1)), r = h.laenge / (s1 - s0), bogen = h.typ === "CIRCULARARC";
      const hEnde = bogen ? h.h + r * (Math.sqrt(1 - s0 * s0) - Math.sqrt(1 - s1 * s1)) : h.h + ((h.g0 + h.g1) / 2) * h.laenge;
      const u = bogen ? (hEnde - h.h - h.g1 * h.laenge) / (h.g0 - h.g1) : h.laenge / 2, v = `${z(h.s + u)} ${z(h.h + h.g0 * u)}`;
      teile.push(bogen ? `<CircCurve length="${z(h.laenge)}" radius="${z(Math.abs(r))}">${v}</CircCurve>` : `<ParaCurve length="${z(h.laenge)}">${v}</ParaCurve>`);
    } else if (i && gerade(a.hoehe[i - 1])) teile.push(`<PVI>${z(h.s)} ${z(h.h)}</PVI>`);
  });
  const l = a.hoehe[a.hoehe.length - 1], ende = gerade(l) ? l.h + l.g0 * l.laenge : null;
  const s1 = Math.sin(Math.atan(l.g1)), s0 = Math.sin(Math.atan(l.g0));
  teile.push(`<PVI>${z(l.s + l.laenge)} ${z(ende ?? (l.typ === "CIRCULARARC" ? l.h + (l.laenge / (s1 - s0)) * (Math.sqrt(1 - s0 * s0) - Math.sqrt(1 - s1 * s1)) : l.h + ((l.g0 + l.g1) / 2) * l.laenge))}</PVI>`);
  return `<Profile><ProfAlign name="${x(a.name)}">${teile.join("")}</ProfAlign></Profile>`;
}

/**
 * EPSG code in a free text: only a number marked "EPSG" or one standing alone ("DHHN2016" and "WGS 1984" are no codes).
 * @param {string|null|undefined} crs e.g. "EPSG:25832", "EPSG-Code 25832", "EPSG Nr. 25832", "25832" @returns {string|null}
 */
export function epsgAus(crs) {
  const m = /\bEPSG(?:[\s:_-]*(?:code|nummer|nr\.?))*[\s:=_-]*(\d{4,5})(?!\d)/i.exec(crs ?? "") ?? /^\s*(\d{4,5})\s*$/.exec(crs ?? "");
  return m ? m[1] : null;
}

/**
 * The LandXML file.
 * @param {{projekt: string, flaechen?: Flaeche[], achsen?: Array<import("./achsgeometrie.js").Achse>, crs?: string, jetzt?: Date}} o
 *   achsen in the same coordinates as the surfaces (x = easting, y = northing); crs free text, e.g. "EPSG:25832"; without a code only its name is written
 * @returns {string} XML text, UTF-8
 */
export function landXml({ projekt, flaechen = [], achsen = [], crs = "", jetzt = new Date() }) {
  const iso = jetzt.toISOString(), epsg = epsgAus(crs);
  const f = flaechen.map((s) => `<Surface name="${x(s.name)}" desc="${x(s.beschreibung)}">${s.kanten.length ? `<SourceData><Breaklines>${s.kanten.map((k) => `<Breakline brkType="standard" name="${x(k.name)}"><PntList3D>${k.punkte.map(p3).join(" ")}</PntList3D></Breakline>`).join("")}</Breaklines></SourceData>` : ""}<Definition surfType="TIN"><Pnts>${s.punkte.map((p, i) => `<P id="${i + 1}">${p3(p)}</P>`).join("")}</Pnts><Faces>${s.dreiecke.map((d) => `<F>${d.map((i) => i + 1).join(" ")}</F>`).join("")}</Faces></Definition></Surface>`).join("");
  const a = achsen.map((k) => `<Alignment name="${x(k.name)}" length="${z(k.lage.reduce((s, e) => s + e.laenge, 0))}" staStart="0"><CoordGeom>${lageXml(k)}</CoordGeom>${hoeheXml(k)}</Alignment>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2" date="${iso.slice(0, 10)}" time="${iso.slice(11, 19)}">`
    + '<Units><Metric areaUnit="squareMeter" linearUnit="meter" volumeUnit="cubicMeter" temperatureUnit="celsius" pressureUnit="milliBars" angularUnit="decimal degrees" directionUnit="decimal degrees"/></Units>'
    + `${crs.trim() ? `<CoordinateSystem${epsg ? ` epsgCode="${epsg}"` : ""} name="${x(crs)}"/>` : ""}<Project name="${x(projekt)}"/><Application name="BIT-Atelier"/>`
    + `${a ? `<Alignments>${a}</Alignments>` : ""}${f ? `<Surfaces>${f}</Surfaces>` : ""}</LandXML>\n`;
}
