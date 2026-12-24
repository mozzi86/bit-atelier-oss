// 108-13: dormers (Schleppgauben) on the GLOBAL roof form of the BIM studio — the data form of `gauben`, their faces in 3D, the plan
// outline, the window in the dormer front and the checks a development plan asks for (distance to the gable, distance below the ridge).
// Pure mathematics, no three.js, no React: the studio (3D, inspector, "Gaube einfügen"), the plan (BimPlan2D, PDF), the IFC export
// and the quantities read the SAME faces from here. The dormer is placed ON the roof faces of dachGeometrie.globalesDach — no second
// roof computation (D-BK-25 style: one slope derivation).
//
// Record (`gauben[]`, all lengths in m): {_idx, edge, u_von_m, u_bis_m, typ: "schlepp", neigung_grad, ruecksprung_m, front_hoehe_m,
//   wand_dicke_m?, fenster?: {b, h, bruestung_m, bodentief?, typeId?}, guid?}
//   edge         hull edge (index into model.footprint, same as envOpenings.edge) whose eave the dormer sits above — a GABLE edge is refused
//   u_von/u_bis  position along that edge from its start point (the same u as the hull openings), m
//   ruecksprung  distance of the dormer front behind the outer face of the hull wall, m (the front stands on the roof, not on the wall)
//   front_hoehe  top of the dormer front above the floor of the top storey, m
//   neigung      slope of the dormer roof, degrees; it must be flatter than the main roof (else the two never meet)
//   fenster      window in the front, b × h with sill above the top-storey floor
//   fenster.bodentief  (2.3 / W-1118-25) floor-length: sill 0, height = front top − GAUBE_FENSTER_STURZ_M (follows the front height)
//   fenster.teilung_u_m (Musterhaus 15.12.2026) optional casement post(s): distance from the window start (the end with the smaller u), m —
//                      one number or a list; wins over fenster.felder
//   fenster.pfosten_breite_m (Musterhaus 23.12.2026) optional width of these posts, m (default GAUBE_PFOSTEN_BREITE_M). From
//                      GAUBE_WANDPFOSTEN_AB_M on the post is a piece of dormer front between two separate windows, not a casement bar
//   fenster.felder     optional number of equal fields (2 = post in the middle) when no teilung_u_m is given; without either: no post
//   fenster.teilung_auto (Musterhaus 16.12.2026) false switches the automatic post off; by default an inner wall of the top storey that meets
//                      the window gets a post there (gaubenAutoTeilung) — only when neither teilung_u_m nor felder is given
//   fenster.teilung_auto_m / teilung_wand_m   DERIVED, never stored: the automatic posts and the points where inner walls meet the
//                      window (gaubenAutoTeilung writes them into the drawn copy of the list; the studio keeps saving the raw records)
//   fenster.typeId     optional opening type of the library (buildingModel WINDOW_TYPES id) for the part of the window that lies in the
//                      knee wall of a FLUSH dormer (gaubenHuellOeffnungen); default "french" (floor-length)
//
// Flush dormer (2.3 / W-1118-05, "fassadenbündig"): ruecksprung ≤ GAUBE_BUENDIG_M. Its front stands in the facade plane, so its window
// may run down below the main roof into the knee wall — that part is a real opening of the hull wall (gaubenHuellOeffnungen, read by
// 3D, plan, PDF/DXF and IFC like every hull opening); a dormer set back on the roof keeps the warning "fenster_im_dach".
//
// Geometry of a Schleppgaube (all heights absolute, m above ±0.00):
//   front line = eave edge moved `ruecksprung` inwards; y_dach = height of the main roof face there (same along the line);
//   front top y_front = floor + front_hoehe; dormer roof rises inwards at `neigung` from the front top until it meets the main roof:
//   d* = (y_front − y_dach) / (tan β − tan α) with β = main slope, α = dormer slope; dormer ridge at y_front + tan α · d*.
//   Faces: front (rectangle y_dach…y_front), two cheeks (triangles), dormer roof (quad). The main roof is NOT cut (overlay, no CSG).
//
// Geometry of a Zwerchgiebel (`typ: "zwerch"`, a cross gable; with `ruecksprung_m: 0` its front stands in the facade plane):
//   `front_hoehe_m` is the EAVE of the cross gable above the top-storey floor (roof plane at its two side lines), `neigung_grad` the
//   pitch of its saddle roof (default: the main pitch, as development plans usually ask for). Ridge across the main ridge, in the
//   middle of the width b: y_first = y_front + b/2 · tan α. Eave lines meet the main roof at d1 = (y_front − y_dach) / tan β, the ridge
//   at d2 = (y_first − y_dach) / tan β behind the front line; the two valleys run from the d1 points to the d2 point.
//   Faces: front (pentagon with the gable), two cheeks (triangles up to d1), two roof faces "dach" and "dach-2" (quads eave – ridge –
//   ridge end – valley start). `grundriss` is the quad front line … d1 line (what the main roof leaves free), `firstLinie` the ridge.
//   108-13d: gaubeGrenzen allows a cross gable up to GAUBE_ZWERCH_NEIGUNG_MAX_GRAD; gaubeDachLinien gives ridge and valleys for the
//   plan. gaubeImSchnitt works on the faces and needs nothing of its own (the pentagon front and both roof faces are cut like any face).
//
// Optional `dach_material` ("ziegel" | "zink", 108-13d): covering of a shed dormer's roof in the picture; missing = exposé layer
// `gaube_dach_material` decides as before (a cross gable is always tiled like the main roof).
//
// In:  dormer record, built model (footprint, storeys), DachErgebnis of the global roof, storey table.
// Out: gaubeBerechnen (faces, window, dimensions, checks), neueGaube, gaubenDreiecke; 2.3 additive: gaubeBuendig, gaubeGrenzen,
//      gaubenHuellOeffnungen (knee-wall part of a flush dormer's window), gaubeImSchnitt (cut lines / elevation in a section).

import { dachEbenen, ebeneHoeheAn } from "./dachGeometrie.js";
import { elevationOf } from "./hoehen.js";
import { schnittRahmen } from "./schnittRahmen.js"; // 115-08: moved / turned-round section
import { wandGeometrie } from "./referenz.js"; // Musterhaus 16.12.2026: body line of an inner wall for the automatic window post

/** Defaults of a new dormer in m / degrees. [ASSUMED] usual EFH values: 2.30 m wide, 20° shed, 1.00 m behind the wall, front top 2.50 m over the floor, window 1.40 × 1.10 on a 1.15 m sill. */
export const GAUBE_STANDARD = Object.freeze({ breite_m: 2.3, neigung_grad: 20, ruecksprung_m: 1.0, front_hoehe_m: 2.5, wand_dicke_m: 0.2, fenster: Object.freeze({ b: 1.4, h: 1.1, bruestung_m: 1.15 }) });

/** Largest setback (m) that still counts as flush with the facade. [ASSUMED] 5 cm: the same threshold the exposé uses (exposeSzene); below
 * it the front is the facade, above it the dormer stands on the roof. */
export const GAUBE_BUENDIG_M = 0.05;

/** Lintel and frame head above a floor-length dormer window, m. [ASSUMED] 0.15 m (usual 0.10–0.20 m lintel + frame head inside the
 * dormer front); way to a proven value: the window detail of the execution planning. */
export const GAUBE_FENSTER_STURZ_M = 0.15;

/** Flattest dormer roof before it counts as a flat roof, degrees. [ASSUMED] 5° after the Flachdachrichtlinie (roofs up to 5° are flat roofs
 * and need a sealing instead of tiles). A warning, not a refusal: a flat-roofed dormer with sealing is buildable, only another detail. */
export const GAUBE_NEIGUNG_MIN_GRAD = 5;

const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;

/** Narrowest casement field a post may leave, m. [ASSUMED] 0.20 m: below it no sash fits a frame (usual frame + sash ≈ 2 × 0.07 m). */
export const GAUBE_FELD_MIN_M = 0.2;
/** Width of a casement post when the record names none, m. */
export const GAUBE_PFOSTEN_BREITE_M = 0.08;
/** From this width on a post is drawn as wall (dormer front / facade) between two framed windows, m. [ASSUMED] wider than any casement bar. */
export const GAUBE_WANDPFOSTEN_AB_M = 0.14;

/**
 * Musterhaus 23.12.2026: width of the posts of a dormer window from its record, kept below the narrowest field so two posts never touch.
 * @param {{pfosten_breite_m?: unknown}|null|undefined} fw dormer window record
 * @param {number[]} teilungen_m posts, m from the window start (fensterTeilungen)
 * @param {number} b window width as built, m
 * @returns {number} m
 */
export function pfostenBreite(fw, teilungen_m, b) {
  const roh = Number(fw?.pfosten_breite_m);
  if (!(roh > 0) || !teilungen_m.length) return GAUBE_PFOSTEN_BREITE_M;
  const rand = [0, ...teilungen_m, b];
  // half a post on either side of a field at most: 80 % of the narrowest field stay glass-free at worst, never an overlap
  const feld = Math.min(...rand.slice(1).map((t, i) => t - rand[i]));
  return r3(Math.min(roh, feld * 0.8));
}

/**
 * Musterhaus 15.12.2026: the casement posts of a dormer window from its record — `teilung_u_m` (one value or a list, m from the window start)
 * wins; else `felder` ≥ 2 equal fields; else none. A post that leaves a field under GAUBE_FELD_MIN_M is dropped and reported, so an
 * imported value that does not fit the window is seen instead of silently moved.
 * Musterhaus 16.12.2026: without either, the automatic posts where inner walls meet the window (teilung_auto_m, gaubenAutoTeilung).
 * @param {{teilung_u_m?: unknown, felder?: unknown, teilung_auto_m?: unknown}|null|undefined} fw dormer window record
 * @param {number} b window width as built, m
 * @returns {{teilungen_m: number[], verworfen: number[], quelle: "eingabe"|"felder"|"auto"|null}} posts sorted, m from the window start;
 *   values left out; where the posts come from (null = none)
 */
export function fensterTeilungen(fw, b) {
  if (!fw || !(b > 0)) return { teilungen_m: [], verworfen: [], quelle: null };
  const roh = fw.teilung_u_m;
  if (roh != null && roh !== "") {
    const werte = (Array.isArray(roh) ? roh : [roh]).map(Number);
    /** @type {number[]} */ const gut = [];
    /** @type {number[]} */ const verworfen = [];
    for (const t of [...werte].sort((p, q) => p - q)) {
      const vorher = gut.length ? gut[gut.length - 1] : 0;
      if (Number.isFinite(t) && t - vorher >= GAUBE_FELD_MIN_M - 1e-9 && b - t >= GAUBE_FELD_MIN_M - 1e-9) gut.push(r3(t));
      else verworfen.push(Number.isFinite(t) ? r3(t) : NaN);
    }
    return { teilungen_m: gut, verworfen, quelle: gut.length ? "eingabe" : null };
  }
  const n = Math.round(Number(fw.felder));
  if (n >= 2 && b / n >= GAUBE_FELD_MIN_M - 1e-9) return { teilungen_m: Array.from({ length: n - 1 }, (_, i) => r3((b * (i + 1)) / n)), verworfen: [], quelle: "felder" };
  // automatic posts were already checked against the fields when they were derived (gaubenAutoTeilung); the window width may have
  // changed since, so they are filtered again — silently, they are no input of the person
  const auto = Array.isArray(fw.teilung_auto_m) ? fw.teilung_auto_m.map(Number).filter((t) => Number.isFinite(t) && t >= GAUBE_FELD_MIN_M - 1e-9 && b - t >= GAUBE_FELD_MIN_M - 1e-9).sort((p, q) => p - q) : [];
  const gut = auto.filter((t, i) => i === 0 || t - auto[i - 1] >= GAUBE_FELD_MIN_M - 1e-9).map(r3);
  return { teilungen_m: gut, verworfen: [], quelle: gut.length ? "auto" : null };
}

/** How far an inner wall may end in front of the window line and still meet it, m. [ASSUMED] 0.60 m: covers the hull wall of a flush
 * dormer (its inner walls end at the inner face of a 0.30–0.50 m knee wall) without reaching walls that stop well inside the room. */
export const GAUBE_WAND_REICHWEITE_M = 0.6;
/** A post nearer than this to the point where a wall meets the window counts as standing at that wall, m. [ASSUMED] half a usual post. */
export const GAUBE_PFOSTEN_TOLERANZ_M = 0.1;

/**
 * Musterhaus 16.12.2026 ("Automatik: Wand trifft Fenster"): where the inner walls of the top storey meet the window of each dormer, and — when
 * the record names neither teilung_u_m nor felder and teilung_auto is not false — a casement post there. Returns a COPY of the list for
 * drawing (plan, sheet, section, 3D, exposé, IFC) with fenster.teilung_auto_m / teilung_wand_m; the records themselves stay unchanged
 * (the studio saves the raw list). A wall meets the window when it is not near-parallel to it (more than 30°), it reaches across the
 * window line or ends at most GAUBE_WAND_REICHWEITE_M before it, and the meeting point leaves both fields at least GAUBE_FELD_MIN_M.
 * @param {ReadonlyArray<any>|null|undefined} gauben stored dormers
 * @param {any} model built model
 * @param {any} dach globalesDach
 * @param {import("./hoehen.js").Geschosse|undefined} gs
 * @param {ReadonlyArray<any>|null|undefined} waende customWalls of the project (all storeys)
 * @returns {any[]} the list (the same array when no dormer changed)
 */
export function gaubenAutoTeilung(gauben, model, dach, gs, waende) {
  if (!Array.isArray(gauben) || !gauben.length || !Array.isArray(waende) || !waende.length || !dach?.ok) return /** @type {any[]} */ (gauben || []);
  let geaendert = false;
  const aus = gauben.map((g) => {
    if (!g || g.fenster === null) return g;
    const erg = gaubeBerechnen(g, model, dach, gs);
    if (!erg.ok || !erg.fenster) return g;
    const [w0, w1] = erg.fenster.punkte3d, b = erg.fenster.b;
    const ex = (w1.x - w0.x) / (b || 1), ez = (w1.z - w0.z) / (b || 1);
    const kante = huellKante(model?.footprint, erg.kante);
    if (!kante) return g;
    const nx = -kante.aussen.x, nz = -kante.aussen.z; // into the house
    /** @type {number[]} */
    const treffer = [];
    for (const w of waende) {
      if (!w?.a || !w?.b || (Number(w.level) || 0) !== erg.level) continue;
      const geo = wandGeometrie(w);
      if (!(geo.laenge_m > 0.05) || Math.abs(geo.richtung.x * nx + geo.richtung.z * nz) < 0.5) continue; // near-parallel to the window
      const ende = (/** @type {number} */ s) => ({ x: geo.koerperMitte.x + geo.richtung.x * s, z: geo.koerperMitte.z + geo.richtung.z * s });
      const [p, q] = [ende(-geo.laenge_m / 2), ende(geo.laenge_m / 2)].map((e) => ({ t: (e.x - w0.x) * ex + (e.z - w0.z) * ez, s: (e.x - w0.x) * nx + (e.z - w0.z) * nz }));
      const [nah, fern] = p.s <= q.s ? [p, q] : [q, p];
      if (!(fern.s > 0) || nah.s > GAUBE_WAND_REICHWEITE_M) continue;
      const t = nah.s >= 0 ? nah.t : nah.t + ((fern.t - nah.t) * (0 - nah.s)) / (fern.s - nah.s);
      if (t >= GAUBE_FELD_MIN_M - 1e-9 && b - t >= GAUBE_FELD_MIN_M - 1e-9) treffer.push(r3(t));
    }
    if (!treffer.length) return g;
    treffer.sort((a, c) => a - c);
    const wand = treffer.filter((t, i) => i === 0 || t - treffer[i - 1] >= GAUBE_FELD_MIN_M - 1e-9);
    const fw = g.fenster || {};
    const eigen = (fw.teilung_u_m != null && fw.teilung_u_m !== "") || Math.round(Number(fw.felder)) >= 2;
    geaendert = true;
    return { ...g, fenster: { ...fw, teilung_wand_m: wand, ...(eigen || fw.teilung_auto === false ? {} : { teilung_auto_m: wand }) } };
  });
  return geaendert ? aus : /** @type {any[]} */ (gauben);
}

/**
 * 2.3: is the dormer flush with the facade (front in the facade plane, setback ≤ GAUBE_BUENDIG_M)?
 * @param {Gaube|null|undefined} g dormer record
 * @returns {boolean}
 */
export function gaubeBuendig(g) {
  const r = Number(g?.ruecksprung_m);
  return Number.isFinite(r) && r >= 0 && r <= GAUBE_BUENDIG_M;
}

/**
 * @typedef {{b: number, h: number, bruestung_m: number, bodentief?: boolean, typeId?: string, teilung_u_m?: number|number[], pfosten_breite_m?: number, felder?: number, felder_oben?: number, riegel_m?: number, teilung_auto?: boolean, teilung_auto_m?: number[], teilung_wand_m?: number[]}} GaubenFenster
 * @typedef {{x: number, z: number}} PktXZ
 * @typedef {{x: number, y: number, z: number}} Pkt3
 * @typedef {object} Gaube
 * @property {number} [_idx]
 * @property {number} edge
 * @property {number} u_von_m
 * @property {number} u_bis_m
 * @property {"schlepp"|"zwerch"} [typ]         shed dormer (default) or cross gable (Zwerchgiebel)
 * @property {number} [neigung_grad]
 * @property {number} [ruecksprung_m]
 * @property {number} [front_hoehe_m]
 * @property {number} [wand_dicke_m]
 * @property {GaubenFenster|null} [fenster]
 * @property {"ziegel"|"zink"} [dach_material]  108-13d: covering of a shed dormer's roof (picture/exposé); missing = the exposé layer decides
 * @property {string} [guid]
 * @typedef {object} GaubenErgebnis
 * @property {true} ok
 * @property {number} level                    top storey level
 * @property {number} kante                    hull edge index (normalised into the footprint)
 * @property {boolean} buendig                 2.3: flush with the facade (gaubeBuendig)
 * @property {number} breite_m
 * @property {number} tiefe_m                  front line to dormer ridge (d*), m
 * @property {number} front_m                  visible front height y_front − y_dach, m
 * @property {number} y_boden_m                floor of the top storey, m
 * @property {number} y_dach_m                 main roof at the front line, m
 * @property {number} y_front_m
 * @property {number} y_first_m                dormer ridge, m
 * @property {number} dach_neigung_grad        108-13d: pitch of the dormer roof as built, degrees
 * @property {Array<{id: "front"|"wange-1"|"wange-2"|"dach"|"dach-2", punkte3d: Pkt3[]}>} flaechen
 * @property {PktXZ[]} [firstLinie]            cross gable only: its ridge in plan, from the front to where it meets the main roof, m
 * @property {{punkte3d: Pkt3[], b: number, h: number, bruestung_m: number, bodentief: boolean, teilungen_m: number[], pfosten_breite_m: number, teilung_quelle?: "eingabe"|"felder"|"auto"|null, kniestock: {u_m: number, sill_m: number, h_m: number, oben_m: number}|null}|null} fenster
 *   teilungen_m (Musterhaus 15.12.2026): casement posts, m from the window start (punkte3d[0]), sorted; empty = one field
 *   pfosten_breite_m (Musterhaus 23.12.2026): width of these posts, m (pfostenBreite)
 *   kniestock (2.3): the part of a flush dormer's window below the wall crown — u_m middle along the edge, sill_m above the wall bottom,
 *   h_m height, oben_m absolute top; null when the window lies wholly in the dormer front (or the dormer is set back)
 * @property {PktXZ[]} grundriss               plan outline (front line to ridge line; cross gable: to the line where its eaves meet the main roof), m
 * @property {PktXZ[]} frontLinie              the two plan points of the front, m
 * @property {{abstandGiebel_m: number, abstandFirstHorizontal_m: number, abstandFirstVertikal_m: number}} masse
 * @property {Array<{code: string, text: string, wert: number}>} warnungen
 * @typedef {{ok: false, grund: "kein-dach"|"giebelseite"|"kante"|"front-im-dach"|"neigung"|"fenster"|"first", text: string}} GaubenFehler
 */

/**
 * Hull edge `i` of a footprint: start, unit vector along it, length and the OUTWARD unit normal.
 * @param {PktXZ[]} fp footprint in m
 * @param {number} i
 * @returns {{a: PktXZ, b: PktXZ, e: PktXZ, len: number, aussen: PktXZ}|null}
 */
export function huellKante(fp, i) {
  if (!Array.isArray(fp) || fp.length < 3) return null;
  const n = fp.length, k = ((Math.round(i) % n) + n) % n;
  const a = fp[k], b = fp[(k + 1) % n];
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  if (len < 1e-6) return null;
  const e = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  const c = fp.reduce((s, p) => ({ x: s.x + p.x / n, z: s.z + p.z / n }), { x: 0, z: 0 });
  let aussen = { x: e.z + 0, z: -e.x + 0 }; // + 0: no −0 in the output
  const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  if (aussen.x * (m.x - c.x) + aussen.z * (m.z - c.z) < 0) aussen = { x: -aussen.x + 0, z: -aussen.z + 0 };
  return { a, b, e, len, aussen };
}

/**
 * The roof plane that falls towards an eave: its upward normal leans outwards over the edge (the steepest such plane wins).
 * @param {import("./dachGeometrie.js").DachErgebnis} dach
 * @param {{aussen: PktXZ}} kante huellKante
 * @returns {{id: any, punkt: Pkt3, normale: Pkt3}|undefined} undefined on a gable edge
 */
function traufEbene(dach, kante) {
  const lehnt = (/** @type {{normale: Pkt3}} */ e) => e.normale.x * kante.aussen.x + e.normale.z * kante.aussen.z;
  return dachEbenen(dach).filter((e) => lehnt(e) > 1e-6).sort((p, q) => lehnt(q) - lehnt(p))[0];
}

/**
 * Faces, window and checks of a dormer on the global roof (see file head).
 * @param {Gaube} g
 * @param {any} model built model (footprint, storeys; createBuildingModel)
 * @param {import("./dachGeometrie.js").DachErgebnis|import("./dachGeometrie.js").DachFehler|null|undefined} dach globalesDach
 * @param {import("./hoehen.js").Geschosse} [gs]
 * @returns {GaubenErgebnis|GaubenFehler}
 */
export function gaubeBerechnen(g, model, dach, gs) {
  if (!dach || !dach.ok || dach.form === "flach") return { ok: false, grund: "kein-dach", text: "Gauben brauchen ein geneigtes Gebäudedach" };
  const kante = huellKante(model?.footprint, Number(g?.edge) || 0);
  if (!kante) return { ok: false, grund: "kante", text: "Hüllkante nicht gefunden" };
  // the roof face that falls towards this eave: its upward normal leans outwards over the edge
  const ebene = traufEbene(dach, kante);
  if (!ebene) return { ok: false, grund: "giebelseite", text: "Diese Kante ist eine Giebelseite — Gauben sitzen auf der Traufseite" };
  const tanB = Math.hypot(ebene.normale.x, ebene.normale.z) / ebene.normale.y; // main slope
  const alpha = ((Number(g?.neigung_grad) > 0 ? Number(g.neigung_grad) : GAUBE_STANDARD.neigung_grad) * Math.PI) / 180;
  const tanA = Math.tan(alpha);
  const zwerch = g?.typ === "zwerch";
  if (!zwerch && !(tanB > tanA + 1e-6)) return { ok: false, grund: "neigung", text: "Gaubendach muss flacher sein als das Hauptdach" };
  const oben = Math.max(0, ...(model.storeys || []).map((s) => Number(s.level)).filter((l) => Number.isFinite(l) && l >= 0));
  const yBoden = elevationOf(oben, gs);
  const r = Number(g?.ruecksprung_m) >= 0 ? Number(g.ruecksprung_m) : GAUBE_STANDARD.ruecksprung_m;
  const u0 = Math.max(0, Math.min(Number(g?.u_von_m) || 0, Number(g?.u_bis_m) || 0));
  const u1 = Math.min(kante.len, Math.max(Number(g?.u_von_m) || 0, Number(g?.u_bis_m) || 0));
  if (u1 - u0 < 0.3) return { ok: false, grund: "kante", text: "Gaube zu schmal (unter 0,30 m)" };
  const P = (/** @type {number} */ u, /** @type {number} */ d) => ({ x: kante.a.x + kante.e.x * u - kante.aussen.x * d, z: kante.a.z + kante.e.z * u - kante.aussen.z * d });
  const f0 = P(u0, r), f1 = P(u1, r);
  const yDach = ebeneHoeheAn(ebene, (f0.x + f1.x) / 2, (f0.z + f1.z) / 2);
  const yFront = yBoden + (Number(g?.front_hoehe_m) > 0 ? Number(g.front_hoehe_m) : GAUBE_STANDARD.front_hoehe_m);
  if (yFront <= yDach + 0.05) return { ok: false, grund: "front-im-dach", text: "Gaubenfront liegt unter dem Hauptdach — Front höher oder weiter nach außen" };
  const p3 = (/** @type {PktXZ} */ p, /** @type {number} */ y) => ({ x: r3(p.x), y: r3(y), z: r3(p.z) });
  // cross gable: saddle roof across the main roof; its pitch is the main pitch unless the record names one
  const tanZ = Number(g?.neigung_grad) > 0 ? tanA : tanB;
  const hw = (u1 - u0) / 2, um = (u0 + u1) / 2;
  const tiefe = zwerch ? (yFront + hw * tanZ - yDach) / tanB : (yFront - yDach) / (tanB - tanA);
  const yFirst = zwerch ? yFront + hw * tanZ : yFront + tanA * tiefe;
  if (zwerch && (yFirst > dach.traufhoehe_m + dach.anstieg_m - 1e-6 || r + tiefe > dach.rahmen.halbB_m - 1e-6)) return { ok: false, grund: "first", text: "Zwerchgiebel reicht bis an den Hauptfirst — schmaler oder niedriger" };
  // inner end of the plan outline: shed dormer at its ridge line, cross gable where its eaves meet the main roof (d1)
  const dInnen = zwerch ? (yFront - yDach) / tanB : tiefe;
  const g0 = P(u0, r + dInnen), g1 = P(u1, r + dInnen);
  const m0 = P(um, r), mR = P(um, r + tiefe);
  /** @type {GaubenErgebnis["flaechen"]} */
  const flaechen = zwerch ? [
    { id: "front", punkte3d: [p3(f0, yDach), p3(f1, yDach), p3(f1, yFront), p3(m0, yFirst), p3(f0, yFront)] },
    { id: "wange-1", punkte3d: [p3(f0, yDach), p3(f0, yFront), p3(g0, yFront)] },
    { id: "wange-2", punkte3d: [p3(f1, yDach), p3(f1, yFront), p3(g1, yFront)] },
    { id: "dach", punkte3d: [p3(f0, yFront), p3(m0, yFirst), p3(mR, yFirst), p3(g0, yFront)] },
    { id: "dach-2", punkte3d: [p3(f1, yFront), p3(m0, yFirst), p3(mR, yFirst), p3(g1, yFront)] },
  ] : [
    { id: "front", punkte3d: [p3(f0, yDach), p3(f1, yDach), p3(f1, yFront), p3(f0, yFront)] },
    { id: "wange-1", punkte3d: [p3(f0, yDach), p3(f0, yFront), p3(g0, yFirst)] },
    { id: "wange-2", punkte3d: [p3(f1, yDach), p3(f1, yFront), p3(g1, yFirst)] },
    { id: "dach", punkte3d: [p3(f0, yFront), p3(f1, yFront), p3(g1, yFirst), p3(g0, yFirst)] },
  ];
  /** @type {GaubenErgebnis["warnungen"]} */
  const warnungen = [];
  /** @type {GaubenErgebnis["fenster"]} */
  let fenster = null;
  const buendig = gaubeBuendig({ ...g, ruecksprung_m: r });
  const kIdx = ((Math.round(Number(g?.edge) || 0) % model.footprint.length) + model.footprint.length) % model.footprint.length;
  // 2.3: wall crown of the knee wall under this eave (the built hull wall of the top storey); without one the roof at the front
  const huellWand = (model.walls || []).find((/** @type {any} */ w) => w.level === oben && w.edge === kIdx && !w.unterirdisch);
  const wandUk = huellWand && Number.isFinite(Number(huellWand.elevation)) ? Number(huellWand.elevation) : yBoden;
  const krone = huellWand && Number(huellWand.height) > 0 ? wandUk + Number(huellWand.height) : yDach;
  if (Number(g?.neigung_grad) > 0 && Number(g.neigung_grad) < GAUBE_NEIGUNG_MIN_GRAD) {
    // warn, not fail: a flat dormer roof with a sealing is buildable — the planner decides the detail (see GAUBE_NEIGUNG_MIN_GRAD)
    warnungen.push({ code: "neigung_flach", text: "Gaubendach unter 5° gilt als Flachdach (Abdichtung statt Deckung)", wert: r3(Number(g.neigung_grad)) });
  }
  const fw = g?.fenster === null ? null : { ...GAUBE_STANDARD.fenster, ...(g?.fenster || {}) };
  if (fw) {
    const bodentief = fw.bodentief === true;
    const b = Math.min(Number(fw.b) || GAUBE_STANDARD.fenster.b, u1 - u0 - 0.2);
    // 2.3: a floor-length window starts on the floor and ends GAUBE_FENSTER_STURZ_M below the front top — it follows a changed front height
    const sill = bodentief ? 0 : Number(fw.bruestung_m) >= 0 ? Number(fw.bruestung_m) : GAUBE_STANDARD.fenster.bruestung_m;
    // top of the front above the window corners: level for a shed dormer, the gable slope for a cross gable
    const yGrenze = zwerch ? yFront + Math.max(0, hw - b / 2) * tanZ : yFront;
    const h = bodentief ? Math.max(0.3, yGrenze - GAUBE_FENSTER_STURZ_M - yBoden) : Number(fw.h) || GAUBE_STANDARD.fenster.h;
    const yu = yBoden + sill, yo = yu + h;
    const w0 = P(um - b / 2, r), w1 = P(um + b / 2, r);
    // A flush dormer's window may reach below the roof: there it lies in the knee wall (an opening of the hull wall, gaubenHuellOeffnungen).
    // Set back on the roof, a window below the roof plane is wrong — warn (the planner raises the front or the sill; not a refusal,
    // the dormer itself is still valid geometry).
    if (!buendig && yu < yDach - 1e-6) warnungen.push({ code: "fenster_im_dach", text: "Fensterbrüstung liegt unter dem Hauptdach an der Gaubenfront", wert: r3(yDach - yu) });
    if (yo > yGrenze - 0.1) warnungen.push({ code: "fenster_sturz", text: "Fenster reicht bis unter 10 cm an die Gaubenoberkante", wert: r3(yGrenze - yo) });
    const kOben = Math.min(yo, krone);
    const kniestock = buendig && yu < krone - 0.05 && kOben - yu >= 0.05
      ? { u_m: r3(um), sill_m: r3(Math.max(0, yu - wandUk)), h_m: r3(kOben - Math.max(yu, wandUk)), oben_m: r3(kOben) } : null;
    const tg = fensterTeilungen(fw, b);
    // the import check of the division: a post outside the window (or leaving a field under 0.20 m) is named, not moved
    for (const v of tg.verworfen) warnungen.push({ code: "teilung_ausserhalb", text: "Fensterteilung liegt außerhalb des Fensters oder lässt ein Feld unter 0,20 m", wert: Number.isFinite(v) ? v : 0 });
    // Musterhaus 16.12.2026: an inner wall meets the window where no post stands (gaubenAutoTeilung found it; the record's own division wins)
    const wandPunkte = Array.isArray(fw.teilung_wand_m) ? fw.teilung_wand_m.map(Number).filter((t) => Number.isFinite(t) && t > 0 && t < b) : [];
    for (const t of wandPunkte) {
      if (!tg.teilungen_m.some((p) => Math.abs(p - t) <= GAUBE_PFOSTEN_TOLERANZ_M + 1e-9)) warnungen.push({ code: "wand_ohne_pfosten", text: "Eine Innenwand trifft das Gaubenfenster, dort steht kein Pfosten", wert: r3(t) });
    }
    fenster = { punkte3d: [p3(w0, yu), p3(w1, yu), p3(w1, yo), p3(w0, yo)], b: r3(b), h: r3(h), bruestung_m: r3(sill), bodentief, teilungen_m: tg.teilungen_m, pfosten_breite_m: pfostenBreite(fw, tg.teilungen_m, b), teilung_quelle: tg.quelle, kniestock };
  }
  // checks a development plan usually asks for: distance to the gable (edge ends) and below the main ridge
  const abstandGiebel = r3(Math.min(u0, kante.len - u1));
  const first = dach.traufhoehe_m + dach.anstieg_m;
  const halbB = dach.rahmen.halbB_m;
  // [ASSUMED] 0.50 m below the main ridge is what development plans commonly ask of a cross gable; a warning, not an error: the
  // limit belongs to the local plan, the geometry is valid either way.
  if (zwerch && first - yFirst < 0.5) warnungen.push({ code: "first_abstand", text: "Zwerchgiebel-First liegt weniger als 0,50 m unter dem Hauptfirst", wert: r3(first - yFirst) });
  return {
    // 108-13d additive: the pitch the dormer roof was built with, degrees (cross gable without own value: the main pitch)
    dach_neigung_grad: r3((Math.atan(zwerch ? tanZ : tanA) * 180) / Math.PI),
    ...(zwerch ? { firstLinie: [{ x: r3(m0.x), z: r3(m0.z) }, { x: r3(mR.x), z: r3(mR.z) }] } : {}),
    ok: true, level: oben, kante: kIdx, buendig, breite_m: r3(u1 - u0), tiefe_m: r3(tiefe), front_m: r3(yFront - yDach), y_boden_m: r3(yBoden), y_dach_m: r3(yDach), y_front_m: r3(yFront), y_first_m: r3(yFirst),
    flaechen, fenster,
    grundriss: [{ x: r3(f0.x), z: r3(f0.z) }, { x: r3(f1.x), z: r3(f1.z) }, { x: r3(g1.x), z: r3(g1.z) }, { x: r3(g0.x), z: r3(g0.z) }],
    frontLinie: [{ x: r3(f0.x), z: r3(f0.z) }, { x: r3(f1.x), z: r3(f1.z) }],
    masse: { abstandGiebel_m: abstandGiebel, abstandFirstHorizontal_m: r3(halbB - r - tiefe), abstandFirstVertikal_m: r3(first - yFirst) },
    warnungen,
  };
}

/**
 * Triangle list of the dormer faces for a three.js BufferGeometry (9 numbers per triangle), fan per face.
 * @param {GaubenErgebnis} erg
 * @returns {number[]}
 */
export function gaubenDreiecke(erg) {
  /** @type {number[]} */
  const pos = [];
  for (const f of erg.flaechen) {
    const p = f.punkte3d;
    for (let i = 1; i + 1 < p.length; i += 1) pos.push(p[0].x, p[0].y, p[0].z, p[i].x, p[i].y, p[i].z, p[i + 1].x, p[i + 1].y, p[i + 1].z);
  }
  return pos;
}

/**
 * 108-13d: the roof lines of a dormer in plan — what the attic floor plan (screen BimPlan2D, sheet vektorPlan.planGrafik → PDF, DXF)
 * draws dashed above the cut plane (DIN 1356-1). Read from the SAME result as 3D and section (gaubeBerechnen), no second geometry.
 *   Cross gable: ridge = firstLinie (front … where it meets the main roof, d2); two valleys from the points where its eaves meet the
 *     main roof (d1, grundriss[3] / grundriss[2]) to the ridge end; drawing outline = pentagon front – d1 points – ridge end (the area
 *     the cross roof covers in plan).
 *   Shed dormer: no ridge and no valley of its own — its upper edge where it meets the main roof IS the inner side of `grundriss`,
 *     already drawn as the outline; both lists stay empty, the drawing outline is `grundriss`.
 * `grundriss` itself stays unchanged (the clear-height lines 124-12 read it as the area with the dormer's clear height).
 * @param {GaubenErgebnis|GaubenFehler|null|undefined} erg gaubeBerechnen
 * @returns {{umriss: PktXZ[], first: PktXZ[][], kehlen: PktXZ[][]}} plan points in m; all empty for a refused dormer
 */
export function gaubeDachLinien(erg) {
  if (!erg || !erg.ok) return { umriss: [], first: [], kehlen: [] };
  const fl = erg.firstLinie;
  if (!Array.isArray(fl) || fl.length < 2 || erg.grundriss.length < 4) return { umriss: erg.grundriss, first: [], kehlen: [] };
  const [f0, f1, g1, g0] = erg.grundriss, ende = fl[1];
  return { umriss: [f0, f1, g1, ende, g0], first: [[fl[0], ende]], kehlen: [[g0, ende], [g1, ende]] };
}

/** 108-13d: steepest saddle roof the inspector offers for a cross gable, degrees. [ASSUMED] 60°: steeper cross gables are rare in
 * residential building and the ridge reaches the main ridge earlier anyway (refusal "first"); way to a proven value: the local plan. */
export const GAUBE_ZWERCH_NEIGUNG_MAX_GRAD = 60;

/**
 * 2.3 / W-1118-25: the limits of the free inputs of a dormer on this eave, derived from the main roof — what the inspector offers.
 *   neigung_min_grad  GAUBE_NEIGUNG_MIN_GRAD (flatter = flat roof, a warning)
 *   neigung_max_grad  main slope − 1° (the dormer roof must be flatter, else it never meets the main roof: refusal "neigung")
 *   lage_max_m        length of the eave edge (u_von/u_bis are clamped to it)
 *   ruecksprung_max_m the setback at which the front top (front_hoehe_m of `g`, else the default) sinks to 5 cm over the roof plane
 *                     (beyond it: refusal "front-im-dach")
 * @param {any} model built model
 * @param {import("./dachGeometrie.js").DachErgebnis|import("./dachGeometrie.js").DachFehler|null|undefined} dach globalesDach
 * @param {Gaube} g the dormer (edge, front_hoehe_m)
 * @param {import("./hoehen.js").Geschosse} [gs]
 * @returns {{neigung_min_grad: number, neigung_max_grad: number, lage_max_m: number, ruecksprung_max_m: number}|null} null without a
 *   pitched roof, on a gable edge or a missing edge
 */
export function gaubeGrenzen(model, dach, g, gs) {
  if (!dach || !dach.ok || dach.form === "flach") return null;
  const kante = huellKante(model?.footprint, Number(g?.edge) || 0);
  if (!kante) return null;
  const ebene = traufEbene(dach, kante);
  if (!ebene) return null;
  const tanB = Math.hypot(ebene.normale.x, ebene.normale.z) / ebene.normale.y;
  const oben = Math.max(0, ...(model.storeys || []).map((/** @type {any} */ s) => Number(s.level)).filter((l) => Number.isFinite(l) && l >= 0));
  const yFront = elevationOf(oben, gs) + (Number(g?.front_hoehe_m) > 0 ? Number(g.front_hoehe_m) : GAUBE_STANDARD.front_hoehe_m);
  const um = kante.len / 2;
  const y0 = ebeneHoeheAn(ebene, kante.a.x + kante.e.x * um, kante.a.z + kante.e.z * um); // roof on the eave line (setback 0)
  return {
    neigung_min_grad: GAUBE_NEIGUNG_MIN_GRAD,
    // 108-13d: a cross gable's saddle roof need not be flatter than the main roof (it meets it along valleys, not along a slope)
    neigung_max_grad: g?.typ === "zwerch" ? GAUBE_ZWERCH_NEIGUNG_MAX_GRAD : Math.max(GAUBE_NEIGUNG_MIN_GRAD, Math.floor((Math.atan(tanB) * 180) / Math.PI) - 1),
    lage_max_m: r3(kante.len),
    ruecksprung_max_m: r3(Math.max(0, (yFront - 0.05 - y0) / tanB)),
  };
}

/**
 * 2.3 / W-1118-05: the knee-wall part of the windows of FLUSH dormers as hull openings — records in the form of `envOpenings`
 * (bauteil/oeffnungen.js) so the one opening chain cuts the knee wall in 3D, draws the window symbol in the plan (screen, PDF/DXF) and
 * writes the IfcWindow + void, exactly like a placed hull window. DERIVED, never stored: the dormer stays the one record (`gauben`);
 * the part above the wall crown stays the pane of the dormer front (gaubeBerechnen.fenster). The opening type is the dormer window's
 * `typeId` (default "french", the floor-length type of WINDOW_TYPES).
 * Marked `abgeleitet: "gaube"` with `gaube_idx` (the dormer's _idx) so readers can pick the dormer instead of an opening; no `_idx`.
 * @param {Gaube[]|null|undefined} gauben dormer records
 * @param {any} model built model (footprint, storeys, walls)
 * @param {import("./dachGeometrie.js").DachErgebnis|import("./dachGeometrie.js").DachFehler|null|undefined} dach globalesDach
 * @param {import("./hoehen.js").Geschosse} [gs]
 * @returns {Array<{level: number, edge: number, u: number, kind: "window", typeId: string, width: number, height: number, sill: number, abgeleitet: "gaube", gaube_idx: number|undefined, pfosten_m?: number[], pfosten_breite_m?: number, guid?: string}>}
 *   pfosten_m (Musterhaus 15.12.2026): the casement posts of the dormer window, m from the opening start — only when it has any
 *   sizes in m (sill above the wall bottom); empty without flush dormers with a window below the wall crown
 */
export function gaubenHuellOeffnungen(gauben, model, dach, gs) {
  if (!Array.isArray(gauben) || !gauben.length || !dach || !dach.ok) return [];
  /** @type {ReturnType<typeof gaubenHuellOeffnungen>} */
  const aus = [];
  for (const g of gauben) {
    const erg = gaubeBerechnen(g, model, dach, gs);
    if (!erg.ok || !erg.fenster?.kniestock) continue;
    const k = erg.fenster.kniestock;
    const typeId = typeof g.fenster?.typeId === "string" && g.fenster.typeId ? g.fenster.typeId : "french";
    aus.push({ level: erg.level, edge: erg.kante, u: k.u_m, kind: "window", typeId, width: erg.fenster.b, height: k.h_m, sill: k.sill_m, abgeleitet: "gaube", gaube_idx: g._idx, ...(erg.fenster.teilungen_m.length ? { pfosten_m: erg.fenster.teilungen_m, ...(erg.fenster.pfosten_breite_m !== GAUBE_PFOSTEN_BREITE_M ? { pfosten_breite_m: erg.fenster.pfosten_breite_m } : {}) } : {}) });
  }
  return aus;
}

/**
 * Musterhaus 23.12.2026: the separate windows between WALL posts (pfosten_breite_m from GAUBE_WANDPFOSTEN_AB_M on), one source for the studio
 * model and the picture. `felder_oben` of the record counts the casements over the whole dormer window, so each window gets its share.
 * @param {{b: number, teilungen_m?: number[], pfosten_breite_m?: number}|null|undefined} fenster gaubeBerechnen(...).fenster
 * @param {{felder_oben?: unknown}|null|undefined} [fw] dormer window record
 * @returns {Array<{u0_m: number, u1_m: number, fluegel_m: number[]}>} m from the window start; fluegel_m = casement posts above the
 *   transom; empty when no post is a wall post
 */
export function gaubenEinzelfenster(fenster, fw) {
  const t = fenster?.teilungen_m || [], br = Number(fenster?.pfosten_breite_m) || 0;
  if (!fenster || !t.length || br < GAUBE_WANDPFOSTEN_AB_M) return [];
  const k = [0, ...t.flatMap((p) => [p - br / 2, p + br / 2]), fenster.b];
  const n = Math.max(1, Math.floor((Number(fw?.felder_oben) || 0) / (t.length + 1)));
  return Array.from({ length: t.length + 1 }, (_, i) => {
    const u0 = r3(k[2 * i]), u1 = r3(k[2 * i + 1]);
    return { u0_m: u0, u1_m: u1, fluegel_m: Array.from({ length: n - 1 }, (_x, j) => r3(u0 + ((u1 - u0) * (j + 1)) / n)) };
  });
}

/**
 * Musterhaus 15.12.2026: the casement posts of a dormer window as short plan marks across its window line (screen plan and sheet).
 * @param {{punkte3d: Pkt3[], b: number, teilungen_m?: number[], pfosten_breite_m?: number}|null|undefined} fenster gaubeBerechnen(...).fenster
 * @param {number} halb half length of a mark across the line, m
 * @returns {Array<[PktXZ, PktXZ]>}
 */
export function gaubenPfosten(fenster, halb) {
  if (!fenster || !Array.isArray(fenster.teilungen_m) || !fenster.teilungen_m.length) return [];
  const [p0, p1] = fenster.punkte3d;
  const l = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
  const ux = (p1.x - p0.x) / l, uz = (p1.z - p0.z) / l;
  // a wall post (Musterhaus 23.12.2026) shows both its edges, a casement bar one mark
  const br = Number(fenster.pfosten_breite_m) || 0;
  const marken = br >= GAUBE_WANDPFOSTEN_AB_M ? fenster.teilungen_m.flatMap((t) => [t - br / 2, t + br / 2]) : fenster.teilungen_m;
  return marken.map((t) => {
    const mx = p0.x + ux * t, mz = p0.z + uz * t;
    return /** @type {[PktXZ, PktXZ]} */ ([{ x: r3(mx - uz * halb), z: r3(mz + ux * halb) }, { x: r3(mx + uz * halb), z: r3(mz - ux * halb) }]);
  });
}

/**
 * 2.3: a dormer in a section — the same projection rule as the canopies (vordach.vordachImSchnitt) and the roof faces: A-A ("x" / null)
 * is the plane z = 0 with s = x, B-B ("z") the plane x = 0 with s = z (referenz.modellImSchnitt turns the model x' = z, z' = −x).
 * Every face the plane crosses gives a CUT line (front: vertical, dormer roof: the slope, cheek: its cut); every other face that is not
 * seen edge-on is drawn as seen in elevation, like the roof faces behind the cut. [ASSUMED] like dachAnsichtImSchnitt the elevation
 * does not ask on which side of the plane the dormer lies; way to a decided value: a viewing direction per section.
 * @param {GaubenErgebnis|GaubenFehler|null|undefined} erg gaubeBerechnen
 * @param {"x"|"z"|null|undefined|import("./schnittRahmen.js").SchnittRahmen} achse section axis, or the frame of a moved / turned-round
 *   section (115-08)
 * @returns {{geschnitten: Array<{teil: string, punkte: Array<{s_m: number, h_m: number}>}>, ansicht: Array<{teil: string, ring: Array<{s_m: number, h_m: number}>}>}}
 *   m; both empty for a refused dormer
 */
export function gaubeImSchnitt(erg, achse) {
  /** @type {ReturnType<typeof gaubeImSchnitt>} */
  const aus = { geschnitten: [], ansicht: [] };
  if (!erg || !erg.ok) return aus;
  const R = schnittRahmen(achse);
  const sv = R.s, qv = R.q;
  const teile = [...erg.flaechen.map((f) => ({ teil: f.id, pts: f.punkte3d })), ...(erg.fenster ? [{ teil: "fenster", pts: erg.fenster.punkte3d }] : [])];
  for (const { teil, pts } of teile) {
    const qs = pts.map(qv);
    if (teil !== "fenster" && Math.min(...qs) < -1e-6 && Math.max(...qs) > 1e-6) {
      /** @type {Array<{s_m: number, h_m: number}>} */
      const schnitt = [];
      for (let i = 0; i < pts.length; i += 1) {
        const a = pts[i], b = pts[(i + 1) % pts.length], qa = qs[i], qb = qs[(i + 1) % pts.length];
        if (Math.abs(qa) <= 1e-6) schnitt.push({ s_m: r3(sv(a)), h_m: r3(a.y) });
        else if (qa * qb < 0) { const t = qa / (qa - qb); schnitt.push({ s_m: r3(sv(a) + (sv(b) - sv(a)) * t), h_m: r3(a.y + (b.y - a.y) * t) }); }
      }
      if (schnitt.length >= 2) aus.geschnitten.push({ teil, punkte: [schnitt[0], schnitt[schnitt.length - 1]] });
      continue;
    }
    const ring = pts.map((p) => ({ s_m: r3(sv(p)), h_m: r3(p.y) }));
    let f2 = 0;
    for (let i = 0; i < ring.length; i += 1) { const u = ring[i], w = ring[(i + 1) % ring.length]; f2 += u.s_m * w.h_m - w.s_m * u.h_m; }
    if (Math.abs(f2) / 2 > 1e-6) aus.ansicht.push({ teil, ring });
  }
  return aus;
}

/**
 * A new dormer for "Gaube einfügen": on `edge`, GAUBE_STANDARD wide and centred on the edge (or at `u_mitte_m`).
 * @param {PktXZ[]} fp footprint in m
 * @param {number} edge
 * @param {number} idx
 * @param {number|null} [u_mitte_m]
 * @returns {Gaube}
 */
export function neueGaube(fp, edge, idx, u_mitte_m = null) {
  const k = huellKante(fp, edge);
  const len = k ? k.len : GAUBE_STANDARD.breite_m * 2;
  const m = u_mitte_m != null ? Number(u_mitte_m) : len / 2;
  const hb = GAUBE_STANDARD.breite_m / 2;
  return { _idx: idx, edge, u_von_m: r3(Math.max(0, m - hb)), u_bis_m: r3(Math.min(len, m + hb)), typ: "schlepp", neigung_grad: GAUBE_STANDARD.neigung_grad, ruecksprung_m: GAUBE_STANDARD.ruecksprung_m, front_hoehe_m: GAUBE_STANDARD.front_hoehe_m, fenster: { ...GAUBE_STANDARD.fenster } };
}
