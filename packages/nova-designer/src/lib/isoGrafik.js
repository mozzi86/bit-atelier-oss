// Isometric sheet of the building model for the plan set (10x plan V2, 12.12.2026): hull and roof seen from the south-east above, as
// the same primitive list as the elevation and the section ({art: "poly"|"text"}, x = right on the drawing in m, z = −up in m), so
// vektorPlan.plansatzPdf draws it without a new writer (skill bit-plan-erstellung PLAN-02).
//
// Projection: an isometric DRAWING, not a projection — lengths along the three axes keep their true size (x and z at ±30°, height
// vertical), so the sheet may carry a scale for those axes (PLAN-01); slanted edges are not to scale, the sheet says so.
//   screen x = (x − z)·cos 30°, screen up = y − (x + z)·sin 30°   (model: x = east, z = south, y = up, metres)
// Hidden parts: painter's rule — faces are sorted far to near by x + y + z of their centre and filled white, as the elevation does.
//
// Shown: the hull facades facing south and east from the lowest point to the eaves (+ parapet of a flat roof), the roof faces and
// gables facing the viewer, the flat roof's top; the openings of the facing hull walls (same list as the elevation, ansichtOeffnungen);
// the dormers (gaubeBerechnen — the same faces as 3D and section) with their window; 12.12.: the roof use (dachBelegung.js — green
// roof from the drainage planner, PV from the energy planner): a green roof tints the flat roof and is named with its area, PV modules
// are drawn as a grid (flat roof: 1 m from the edge, raised 15 cm; pitched roof: on the visible face turned most to the south), the
// label names kWp and module count. Colour never carries alone (PLAN-08): every use is also named in text. Not shown yet: canopies,
// terrain.
//
// In: built model (createBuildingModel: footprint, parapetHeight, fusshoehe_m), global roof (dachGeometrie). Out: {elemente, bbox}.
// Pure, no DOM.
import { aussenNormale } from "@core/lib/massing/gelaendePruefung.js";
import { globaleTraufhoehe_m } from "@core/lib/bauteil/ebenen.js";
import { detailgradFuer } from "@core/lib/plan/massstab.js";
import { gaubeBerechnen, huellKante } from "@core/lib/bauteil/gauben.js";
import { MODUL } from "./dachBelegung.js";

const C30 = Math.cos(Math.PI / 6);
const S30 = 0.5;
const STRICH = "#18181b";
const WEISS = "#ffffff";
/** Light grey of roof faces, so roof and facade stay apart in black-and-white print too [ASSUMED: same family as the elevation's plinth]. */
const DACH_TON = "#e7e5e4";
/** Tint of a green roof [ASSUMED: light sedum green, readable as grey in black-and-white print]. */
const GRUEN_TON = "#d9ead3";
/**
 * Steepest roof pitch in degrees a green roof is drawn on. [ASSUMED] FLL green roof guideline: extensive greening up to about 30°
 * with shear protection above 15°; steeper faces stay roof-coloured and the label says why.
 */
export const GRUENDACH_MAX_NEIGUNG_GRAD = 30;
/** Fill of a PV module [ASSUMED: dark slate, the usual module look]. */
const PV_TON = "#64748b";
/** Gap between PV modules and distance from the roof edge, metres [ASSUMED: maintenance gap / usual setback of a flat roof]. */
const PV_FUGE_M = 0.3, PV_RAND_M = 1.0;

/** @param {{x: number, z: number}} p @param {Array<{x: number, z: number}>} poly @returns {boolean} */
function innen(p, poly) {
  let drin = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) drin = !drin;
  }
  return drin;
}

/** Fill of the terrain grid [ASSUMED: light earth tone, reads as pale grey in black-and-white print]. */
const GELAENDE_TON = "#ecebe3";
/** Terrain grid: cell size and margin around the footprint in m [ASSUMED: 1 m cells show slopes, 4 m margin shows the plot edge near the house]. */
export const GELAENDE_RASTER_M = 1, GELAENDE_RAND_M = 4;

/** Glass of windows and doors, the elevation's opening grey [ASSUMED, as ansichtGrafik OEFFNUNG_FARBE]. */
const OEFFNUNG_FARBE = "#e2e8f0";

/** Viewer direction (south-east above), model axes; a face is seen when its outward normal points towards it. */
const BLICK = Object.freeze({ x: 1, y: 1, z: 1 });

/**
 * Isometric point of a model point.
 * @param {{x: number, y: number, z: number}} p model metres (x east, y up, z south)
 * @returns {{x: number, z: number}} drawing metres (x right, z = −up)
 */
export function isoPunkt(p) {
  return { x: (p.x - p.z) * C30, z: -(p.y - (p.x + p.z) * S30) };
}

/** Steepest pitch of the sloped roof faces in degrees (gables excluded); 0 without faces. @param {any} dach */
function steilsteNeigung(dach) {
  let max = 0;
  for (const f of dach?.flaechen || []) {
    if (f.art === "giebel" || !f.normale) continue;
    const n = f.normale;
    max = Math.max(max, (Math.acos(Math.min(1, Math.abs(n.y) / (Math.hypot(n.x, n.y, n.z) || 1))) * 180) / Math.PI);
  }
  return max;
}

/**
 * Isometric graphic of hull and roof.
 * @param {{model: any, dach?: any, massstab?: number, t?: (s: string) => string,
 *   oeffnungen?: import("./ansichtGrafik.js").AnsichtOeffnung[], gauben?: any[], geschosse?: any, belegung?: {gruen_m2: number, gruenAnteil: number, pv_kwp: number, module: number}|null, gelaende?: ((p: {x: number, z: number}) => number)|null}} e
 *   massstab: 1:n of the sheet (line weights only); oeffnungen: hull openings in model metres (as the elevation gets them);
 *   gauben: stored dormers, computed here with gaubeBerechnen(g, model, dach, geschosse);
 *   gelaende: terrain height function (model metres → m relative to ±0,00; the governing layer, new ground where one exists, as the
 *   elevations take it); drawn as a grid around the house up to GELAENDE_RAND_M, behind everything else. null = no terrain.
 *   belegung: roof use from dachBelegungAus() (gruen_m2, gruenAnteil, pv_kwp, module); null = nothing on the roof
 * @returns {{elemente: any[], bbox: {x0: number, z0: number, x1: number, z1: number}|null, markiert: any[]}}
 */
export function isoGrafik({ model, dach = null, massstab = 100, t = (s) => s, oeffnungen = [], gauben = [], geschosse = undefined, belegung = null, gelaende = null }) {
  const fp = Array.isArray(model?.footprint) ? model.footprint : [];
  if (fp.length < 3) return { elemente: [], bbox: null, markiert: [] };
  const lg = detailgradFuer(massstab).linienGruppe;
  const oben = globaleTraufhoehe_m(model);
  const flach = !dach || !dach.ok || dach.form === "flach";
  const para = flach ? Number(model.parapetHeight) || 0 : 0;
  const unten = Math.min(Number(model.fusshoehe_m) || 0, 0);
  /** @type {Array<{tiefe: number, pts3: Array<{x: number, y: number, z: number}>, fill: string, ebene: string}>} */
  const teile = [];
  const tiefe = (/** @type {Array<{x: number, y: number, z: number}>} */ ps) => ps.reduce((s, q) => s + q.x + q.y + q.z, 0) / ps.length;

  fp.forEach((/** @type {{x: number, z: number}} */ a, /** @type {number} */ i) => {
    const b = fp[(i + 1) % fp.length];
    const n = aussenNormale(a, b, fp);
    if (!n || n.x * BLICK.x + n.z * BLICK.z <= 1e-3) return;
    const h = oben + para;
    // terrain below ±0,00 at a corner: the facade reaches down to it (visible plinth, as the elevations draw it)
    const fuss = (/** @type {{x: number, z: number}} */ q) => { const g = typeof gelaende === "function" ? Number(gelaende(q)) : NaN; return Number.isFinite(g) ? Math.min(unten, g) : unten; };
    const pts3 = [{ x: a.x, y: fuss(a), z: a.z }, { x: b.x, y: fuss(b), z: b.z }, { x: b.x, y: h, z: b.z }, { x: a.x, y: h, z: a.z }];
    const tf = tiefe(pts3);
    teile.push({ tiefe: tf, pts3, fill: WEISS, ebene: "fassade" });
    // openings of this wall: drawn right after their facade (same depth + ε) and 1 cm in front of it, so nothing slips between them
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    for (const o of oeffnungen || []) {
      if (!o || L < 1e-6 || Math.hypot(o.a.x - a.x, o.a.z - a.z) > 1e-3 || Math.hypot(o.b.x - b.x, o.b.z - b.z) > 1e-3) continue;
      const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
      const auf = (/** @type {number} */ u, /** @type {number} */ y) => ({ x: a.x + ux * u + n.x * 0.01, y, z: a.z + uz * u + n.z * 0.01 });
      const u0 = o.u - o.breite_m / 2, u1 = o.u + o.breite_m / 2;
      teile.push({ tiefe: tf + 1e-6, pts3: [auf(u0, o.unten_m), auf(u1, o.unten_m), auf(u1, o.oben_m), auf(u0, o.oben_m)], fill: OEFFNUNG_FARBE, ebene: "oeffnung" });
    }
  });
  if (flach) {
    const pts3 = fp.map((/** @type {{x: number, z: number}} */ p) => ({ x: p.x, y: oben + para, z: p.z }));
    teile.push({ tiefe: Infinity, pts3, fill: belegung && belegung.gruen_m2 > 0 ? GRUEN_TON : DACH_TON, ebene: "dach" }); // seen from above: always in front of the facades below it
  } else {
    // 13.12.: a green roof on a pitched roof tints every sloped face up to GRUENDACH_MAX_NEIGUNG_GRAD (pitch from the face normal)
    const gruen = !!(belegung && belegung.gruen_m2 > 0);
    for (const f of dach.flaechen || []) {
      const nn = f.normale;
      if (nn.x * BLICK.x + nn.y * BLICK.y + nn.z * BLICK.z <= 1e-3) continue;
      const neigung = (Math.acos(Math.min(1, Math.abs(nn.y) / (Math.hypot(nn.x, nn.y, nn.z) || 1))) * 180) / Math.PI;
      const fill = f.art === "giebel" ? WEISS : gruen && neigung <= GRUENDACH_MAX_NEIGUNG_GRAD + 1e-6 ? GRUEN_TON : DACH_TON;
      teile.push({ tiefe: tiefe(f.punkte3d), pts3: f.punkte3d, fill, ebene: f.art === "giebel" ? "fassade" : "dach" });
    }
  }
  // dormers: a dormer sits ON a roof face, so sorting its small faces by centre against that large face fails (the roof face's centre
  // can lie nearer and would cover the dormer front — seen on the first test sheet). Each dormer is therefore drawn right after the
  // roof face it stands on (the face leaning out over its eave edge, as gauben.traufEbene picks it), its own faces sorted among
  // themselves; a dormer on a roof face turned away is left out with that face.
  if (!flach) for (const g of gauben || []) {
    const erg = gaubeBerechnen(g, model, dach, geschosse);
    if (!erg.ok) continue;
    const aussen = huellKante(fp, erg.kante)?.aussen;
    const traeger = aussen ? teile.filter((p) => p.ebene === "dach")
      .map((p) => ({ p, l: (dach.flaechen || []).find((f) => f.punkte3d === p.pts3)?.normale }))
      .filter((x) => x.l && x.l.x * aussen.x + x.l.z * aussen.z > 1e-6)
      .sort((x, y) => (y.l.x * aussen.x + y.l.z * aussen.z) - (x.l.x * aussen.x + x.l.z * aussen.z))[0]?.p : null;
    if (!traeger) continue;
    const eigen = erg.flaechen.map((f) => ({ t: tiefe(f.punkte3d), pts3: f.punkte3d, fill: f.id.startsWith("dach") ? DACH_TON : WEISS, front: f.id === "front" }))
      .sort((x, y) => x.t - y.t);
    let k = 1;
    for (const f of eigen) {
      teile.push({ tiefe: traeger.tiefe + 1e-6 * k++, pts3: f.pts3, fill: f.fill, ebene: "gaube" });
      if (f.front && erg.fenster) {
        // the window may reach below the dormer front into the knee wall (a flush dormer); above the roof only the part on the front
        // shows — the rest is the hull opening of the facade, drawn there. The window lies in the front plane, so clamping y keeps it in it.
        const yMin = Math.min(...f.pts3.map((q) => q.y));
        const fe = erg.fenster.punkte3d.map((q) => ({ ...q, y: Math.max(q.y, yMin) }));
        if (Math.max(...fe.map((q) => q.y)) - yMin > 1e-3) teile.push({ tiefe: traeger.tiefe + 1e-6 * k++, pts3: fe, fill: OEFFNUNG_FARBE, ebene: "oeffnung" });
      }
    }
  }
  // PV modules: after the roof they lie on (flat roof: after everything; pitched: right after the carrying face)
  /** @type {string[]} */
  const belegText = [];
  if (belegung && belegung.module > 0) {
    let gesetzt = 0;
    const mb = MODUL.breite_m, ml = MODUL.laenge_m;
    if (flach) {
      const y = oben + para + 0.15;
      const xs = fp.map((/** @type {any} */ q) => q.x), zs = fp.map((/** @type {any} */ q) => q.z);
      for (let z = Math.min(...zs) + PV_RAND_M; z + ml <= Math.max(...zs) - PV_RAND_M + 1e-9 && gesetzt < belegung.module; z += ml + PV_FUGE_M) {
        for (let x = Math.min(...xs) + PV_RAND_M; x + mb <= Math.max(...xs) - PV_RAND_M + 1e-9 && gesetzt < belegung.module; x += mb + PV_FUGE_M) {
          const ecken = [{ x, z }, { x: x + mb, z }, { x: x + mb, z: z + ml }, { x, z: z + ml }];
          if (!ecken.every((q) => innen(q, fp))) continue;
          teile.push({ tiefe: Infinity, pts3: ecken.map((q) => ({ x: q.x, y, z: q.z })), fill: PV_TON, ebene: "pv" });
          gesetzt += 1;
        }
      }
    } else {
      // the visible face turned most to the south (+z); only a four-cornered face gets a module grid (bilinear in its corners)
      const flaeche = (dach.flaechen || []).filter((/** @type {any} */ f) => f.art !== "giebel" && f.punkte3d.length === 4
        && f.normale.x * BLICK.x + f.normale.y * BLICK.y + f.normale.z * BLICK.z > 1e-3)
        .sort((/** @type {any} */ a, /** @type {any} */ b) => b.normale.z - a.normale.z)[0];
      const traeger = flaeche ? teile.find((p) => p.pts3 === flaeche.punkte3d) : null;
      if (flaeche && traeger) {
        const [P0, P1, P2, P3] = flaeche.punkte3d;
        const Lu = Math.hypot(P1.x - P0.x, P1.y - P0.y, P1.z - P0.z), Lv = Math.hypot(P3.x - P0.x, P3.y - P0.y, P3.z - P0.z);
        const n = flaeche.normale, off = 0.1;
        const auf = (/** @type {number} */ u, /** @type {number} */ v) => {
          const a = u / Lu, b = v / Lv;
          const lerp = (/** @type {"x"|"y"|"z"} */ k) => (1 - a) * (1 - b) * P0[k] + a * (1 - b) * P1[k] + a * b * P2[k] + (1 - a) * b * P3[k];
          return { x: lerp("x") + n.x * off, y: lerp("y") + n.y * off, z: lerp("z") + n.z * off };
        };
        let k = 1;
        for (let v = PV_FUGE_M; v + ml <= Lv - PV_FUGE_M + 1e-9 && gesetzt < belegung.module; v += ml + PV_FUGE_M) {
          for (let u = PV_FUGE_M; u + mb <= Lu - PV_FUGE_M + 1e-9 && gesetzt < belegung.module; u += mb + PV_FUGE_M) {
            teile.push({ tiefe: traeger.tiefe + 1e-7 * k++, pts3: [auf(u, v), auf(u + mb, v), auf(u + mb, v + ml), auf(u, v + ml)], fill: PV_TON, ebene: "pv" });
            gesetzt += 1;
          }
        }
      }
    }
    const kwp = String(Math.round(belegung.pv_kwp * 10) / 10).replace(".", ",");
    belegText.push(gesetzt < belegung.module
      ? t("PV {{kwp}} kWp — {{n}} von {{m}} Modulen passen aufs Dach").replace("{{kwp}}", kwp).replace("{{n}}", String(gesetzt)).replace("{{m}}", String(belegung.module))
      : t("PV {{kwp}} kWp — {{n}} Module").replace("{{kwp}}", kwp).replace("{{n}}", String(gesetzt)));
  }
  if (belegung && belegung.gruen_m2 > 0) {
    belegText.push(t("Gründach {{m2}} m²").replace("{{m2}}", String(Math.round(belegung.gruen_m2)))
      + (flach || steilsteNeigung(dach) <= GRUENDACH_MAX_NEIGUNG_GRAD + 1e-6 ? ""
        : " (" + t("über {{grad}}° Neigung nicht begrünt").replace("{{grad}}", String(GRUENDACH_MAX_NEIGUNG_GRAD)) + ")"));
  }
  teile.sort((p, q) => p.tiefe - q.tiefe);

  // 13.12. terrain: grid cells around the house at the terrain height, sorted back to front and drawn before the house (the house
  // stands on the ground and covers what lies behind it). Cells whose centre lies in the footprint are left out.
  /** @type {any[]} */
  const boden = [];
  let hMin = Infinity, hMax = -Infinity;
  if (typeof gelaende === "function") {
    const xs = fp.map((/** @type {{x: number}} */ p) => p.x), zs = fp.map((/** @type {{z: number}} */ p) => p.z);
    const r = GELAENDE_RASTER_M, x0 = Math.min(...xs) - GELAENDE_RAND_M, z0 = Math.min(...zs) - GELAENDE_RAND_M;
    const nx = Math.ceil((Math.max(...xs) + GELAENDE_RAND_M - x0) / r), nz = Math.ceil((Math.max(...zs) + GELAENDE_RAND_M - z0) / r);
    const hoehe = (/** @type {number} */ x, /** @type {number} */ z) => { const h = Number(gelaende({ x, z })); return Number.isFinite(h) ? h : 0; };
    /** @type {Array<{tiefe: number, pts3: Array<{x: number, y: number, z: number}>}>} */
    const zellen = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const xa = x0 + i * r, za = z0 + j * r;
      if (innen({ x: xa + r / 2, z: za + r / 2 }, fp)) continue;
      const pts3 = [[xa, za], [xa + r, za], [xa + r, za + r], [xa, za + r]].map(([x, z]) => ({ x, y: hoehe(x, z), z }));
      for (const q of pts3) { hMin = Math.min(hMin, q.y); hMax = Math.max(hMax, q.y); }
      zellen.push({ tiefe: tiefe(pts3), pts3 });
    }
    zellen.sort((p, q) => p.tiefe - q.tiefe);
    for (const c of zellen) boden.push({ art: "poly", pts: c.pts3.map(isoPunkt), fill: GELAENDE_TON, stroke: STRICH, breite_mm: lg.duenn, deckkraft: 0.6, ebene: "gelaende" });
  }
  if (boden.length) {
    const f = (/** @type {number} */ v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2).replace(".", ",");
    belegText.push(t("Gelände {{min}} bis {{max}} m bezogen auf ±0,00").replace("{{min}}", f(hMin)).replace("{{max}}", f(hMax)));
  }

  /** @type {any[]} */
  const el = [...boden, ...teile.map((p) => ({ art: "poly", pts: p.pts3.map(isoPunkt), fill: p.fill, stroke: STRICH, breite_mm: lg.ansicht, ebene: p.ebene }))];
  const alle = el.flatMap((e) => e.pts);
  const bbox = { x0: Math.min(...alle.map((p) => p.x)), x1: Math.max(...alle.map((p) => p.x)), z0: Math.min(...alle.map((p) => p.z)), z1: Math.max(...alle.map((p) => p.z)) };
  const k = massstab / 1000; // metres per mm on paper
  el.push({ art: "text", x: (bbox.x0 + bbox.x1) / 2, z: bbox.z1 + 8 * k, text: t("Isometrie von Südost — Maße entlang der Achsen maßstäblich, Schrägen nicht"), groesse_mm: 2.5, ebene: "beschriftung" });
  belegText.forEach((text, i) => el.push({ art: "text", x: (bbox.x0 + bbox.x1) / 2, z: bbox.z1 + (13 + 5 * i) * k, text, groesse_mm: 2.5, ebene: "beschriftung" }));
  return { elemente: el, bbox: { ...bbox, z1: bbox.z1 + (15 + 5 * belegText.length) * k }, markiert: [] };
}
