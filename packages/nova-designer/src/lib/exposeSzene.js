// W-1118-28 (step 2): what the exposé picture adds to the studio scene — the parts a presentation needs and the studio does
// not draw. Two sources, both the building model of the app (one truth, no second house):
//
//   DERIVED from the model as it is: the roof as a body (tile layer with eave and verge overhang, soffit, ridge cap), gutters
//   and downpipes, the dormer roofs with overhang and the dormer window frames, the leaf of every hull door.
//
//   READ from the model field `expose_layer` (optional; absent = none of it): chimney, outside stairs with landing and
//   railing, and the surroundings — ground surfaces (street, pavement, paving, gravel, terrace), kerbs, hedges, walls, trees,
//   shrubs, a distant tree ring, neighbouring houses — plus named eye-level views. All lengths in m, model axes (x east,
//   y up, z south); ground objects follow the terrain of the model (`hoehe`).
//
// `expose_layer` (every key optional):
//   dach:          {traufueberstand_m, ortgangueberstand_m, rinne: boolean}
//   kamin:         {x, z, b_m, t_m, ueber_first_m, material}   material: "putz" (default) | "blech" (clad chimney head)
//   gaube_material: "holz" (default) | "blech" | "putz"   cladding of dormer front and cheeks
//   gaube_dach_material: "ziegel"                         roof of a shed dormer covered like the main roof (default: zinc, or sheet metal with "blech");
//                                                         a dormer's own `dach_material` (building model, 108-13d) wins over this layer value
//   115-06: both dormer keys and the tile look of the main roof are FALLBACKS — the building model's material assignment
//   (`materialien` = the record's material_layer, dormer fields material_front/_wangen/_dach, bauteil/materialZuweisung.js) is read first
//   aussentreppen: [{edge, u_von_m, u_bis_m, level, podest_tiefe_m, steigung_m, auftritt_m, gelaender}]   steps run outwards
//   (hull windows and dormer windows may carry `felder`, `felder_oben`, `riegel_m`: casement division, see `teilung`)
//   umfeld:        {flaechen: [{art, x0, x1, z0, z1}], bordsteine: [{x0, x1, z0, z1}], hecken: [{x0, x1, z0, z1, hoehe_m}],
//                   (a surface with `oberkante_m` is a level slab, e.g. a terrace), kuebel: [{x, z, b_m, hoehe_m, y_m?}],
//                   sitzgruppen: [{x, z, y_m?, laengs: "x"|"z"}], mauern: [{x0, x1, z0, z1, hoehe_m}], baeume: [{x, z, hoehe_m, krone_m, seed}],
//                   straeucher: [{x, z, r_m, hoehe_m, seed}], baumring: {x, z, r_min_m, r_max_m, anzahl, frei: [{x0, x1, z0, z1}]},
//                   nachbarn: [{x0, x1, z0, z1, traufe_m, neigung_grad, first: "x"|"z", dach: "rot"|"grau"}],
//                   sichtschutz: [{x0, x1, z0, z1, hoehe_m, y_m?, material?}]   screen along the longer side: timber slats, or
//                                  material "trespa" = closed anthracite HPL panels between aluminium posts
//                   carports: [{x0, x1, z0, z1, hoehe_m}]   timber carport: posts and a flat roof plate, hoehe_m = top of the roof above the highest ground
//   blicke:        [{name, pos: [x, y, z], ziel: [x, y, z], fov_grad, augenhoehe_m?}]
//   innen:         {pflanzen: [{x, z, level, hoehe_m, y_m?}], borde: [{x0, x1, z0, z1, level, hoehe_m}]}   pot plants (on the floor, or
//                  on a worktop with y_m above the floor) and wall shelves with a few jars
//
//   Furniture is NOT in this layer: it is the furnishing of the apartment planner (BuildingComplex.moeblierung), handed in as
//   `moebel` and given bodies by exposeMoebel.js; floors and ceilings inside the hull are derived from the storeys.
//
// The numbers are a picture, not a design: gutter sizes, railing bars, door leaf and tree crowns are drawing sizes [ASSUMED].
//
// In:  built model, global roof, storey table, dormers, hull openings, `expose_layer`, terrain height function, materials.
// Out: a THREE.Group to add for the frame, a predicate for studio meshes the group replaces, a dispose function.

import * as THREE from "three";
import { gaubenEinzelfenster, huellKante, gaubeBerechnen } from "@core/lib/bauteil/gauben.js";
import { elevationOf, deckenLage } from "@core/lib/bauteil/hoehen.js";
import { mitTreppenLoechern } from "@core/lib/bauteil/treppe.js";
import { treppePrismen, treppeErgebnis } from "@core/lib/plan/treppePlan.js"; // Musterhaus 06.12.2026: stair bodies drawn by the picture (snapped to walls)
import { treppenBezug } from "@core/lib/bauteil/treppeRegeln.js";
import { geschosshoehe } from "@core/lib/bauteil/hoehen.js";
import { moebelKoerper, moebelPunkt } from "./exposeMoebel.js";
import { baustoff } from "@core/lib/bauteil/erscheinung.js";
import { exposeStil, gaubeMaterial as gaubeMaterialModell, huellMaterial } from "@core/lib/bauteil/materialZuweisung.js";

/** Roof body of the picture, m. [ASSUMED] 0.30 m build-up (rafters, insulation, battens, tiles), overhangs as usual on a rendered house. */
export const DACH_BILD = Object.freeze({ aufbau_m: 0.3, traufueberstand_m: 0.5, ortgangueberstand_m: 0.25, rinne_r_m: 0.075, fallrohr_r_m: 0.05, first_r_m: 0.115 });
/** Outside stair defaults, m. [ASSUMED] 15 / 30 cm steps (DIN 18065 allows 14–19 / 26–37 for a building entrance), landing 1.50 m deep. */
export const AUSSENTREPPE_STANDARD = Object.freeze({ podest_tiefe_m: 1.5, steigung_m: 0.15, auftritt_m: 0.3, gelaender_m: 1.0 });

/**
 * Texture coordinates in metres for one vertex, box-projected in world space: a level face reads (x, z); every other face
 * reads the distance along its level direction (the eave of a roof face, the length of a wall) and the distance up the
 * face (y for a wall, the slope length for a roof). So tile courses lie level on every roof face and boards stand upright.
 * @param {{x: number, y: number, z: number}} p world position, m
 * @param {{x: number, y: number, z: number}} n unit normal
 * @returns {[number, number]} (u, v) in m
 */
export function texturKoordinaten(p, n) {
  const hl = Math.hypot(n.x, n.z);
  if (hl < 0.2) return [p.x, p.z];
  const hx = n.x / hl, hz = n.z / hl;
  return [-p.x * hz + p.z * hx, p.y / hl];
}

/**
 * Material key for dormer front and cheeks from `expose_layer.gaube_material`.
 * @param {unknown} wert "holz" | "blech" | "putz"; anything else = wood
 * @returns {string} key of materialien().mat
 */
export function exposeGaubeMaterial(wert) {
  return wert === "blech" ? "rinne" : wert === "putz" ? "putz" : "holz";
}

/**
 * Risers of an outside stair from the height it has to climb: landing top minus ground at the foot, in whole risers of at
 * most `steigung_m` (at least one). Pure; the stair follows the terrain of the model instead of a stored count.
 * @param {number} hoehe_m landing top above the ground at the foot, m
 * @param {number} [steigung_m]
 * @returns {{stufen: number, steigung_m: number}} risers (the last one is the landing edge) and their exact height
 */
export function aussentreppeStufen(hoehe_m, steigung_m = AUSSENTREPPE_STANDARD.steigung_m) {
  const h = Math.max(0, Number(hoehe_m) || 0);
  const n = Math.max(1, Math.ceil(h / steigung_m - 1e-6));
  return { stufen: n, steigung_m: h > 0 ? h / n : steigung_m };
}

/** Deterministic random numbers (mulberry32). @param {number} seed */
function zufall(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const V3 = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => new THREE.Vector3(x, y, z);

/**
 * 108-03 follow-up: do the hull slabs of the built model reach the outer face of the facade? They do where the envelope build-up
 * states neither a slab-edge shell nor an insulation layer (deckenRand.js: no inset) — then their edge stands in front of every
 * floor-length window as a light band, and the picture leaves the slabs out. With an inset the slabs end inside the wall and are drawn.
 * Storey slabs = no id (the base slab "-1" keeps the footprint by rule) and no collar-beam floor.
 * @param {any} model built model (createBuildingModel: footprint, slabs[].polygon in m)
 * @returns {boolean}
 */
export function huellDeckenBisAussen(model) {
  const fp = Array.isArray(model?.footprint) ? model.footprint : [];
  const decken = (Array.isArray(model?.slabs) ? model.slabs : []).filter((/** @type {any} */ sl) => sl.id === undefined && !sl.kehlbalkenlage && Array.isArray(sl.polygon));
  if (fp.length < 3 || !decken.length) return false;
  const breite = (/** @type {Array<{x: number}>} */ pts) => Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
  return decken.some((/** @type {any} */ sl) => breite(sl.polygon) > breite(fp) - 1e-3);
}

/**
 * Builds the additions of the exposé picture (see file head).
 * @param {object} e
 * @param {any} e.model built model (footprint, storeys)
 * @param {any} e.dach globalesDach result (or null / not ok)
 * @param {any} e.gs storey table
 * @param {any[]} [e.gauben]
 * @param {any[]} [e.envOpenings] hull openings; `y_unten_m` (absolute lower edge of the hole) leads over level + sill. 108-04: the studio
 *   passes ALL hull openings (placed and rule openings incl. the entrance, huellOeffnungen.js) with `riegel_m` (transom above the bottom, m)
 * @param {Record<string, any>|null} [e.layer] the model's `expose_layer`
 * @param {Array<{x: number, z: number, rot: number, level: number, def: any}>} [e.moebel] furniture of the model with storey and type (exposeMoebel.moebelAufloesen)
 * @param {any[]} [e.customWalls] drawn walls {a, b, level, thickness, height} — a low wall (parapet, counter back) gets a cap
 * @param {any[]} [e.customStairs] stairs of the model: their slab openings (treppe.mitTreppenLoechern) stay open in floors and ceilings
 * @param {any[]} [e.customZones] rooms of the model {points, level, boden?}: a room with `boden` (a material key of the look, "fliese" =
 *   light grey tiles) gets that floor instead of the storey's default (Musterhaus 06.12.2026: hall, baths, store rooms tiled)
 * @param {(x: number, z: number) => number} e.hoehe terrain height at a plan point, m
 * @param {Record<string, THREE.Material>} e.mat materials of the look (exposeBild.materialien)
 * @param {Record<string, any>|null} [e.materialien] 115-06: the model's material_layer (read before the exposé layer keys)
 * @returns {{gruppe: THREE.Group, gaubeMaterial: string, gaubeTeil: (ud: Record<string, any>) => string|null, ersetzt: (ud: Record<string, any>) => boolean, frei: () => void}}
 */
export function exposeSzeneBauen({ model, dach, gs, gauben = [], envOpenings = [], layer = null, moebel = [], customWalls = [], customStairs = [], customZones = [], hoehe, mat, materialien = null }) {
  const deckenWeg = huellDeckenBisAussen(model); // 108-03 follow-up, see there
  const L = layer || {};
  // 115-06: the look of a catalogue material of the model; cladding (front, cheeks) shows metal as the sheet look "rinne", a tile
  // or slate cladding has no wall look in the picture (null → the default)
  const stilVon = (/** @type {string|null} */ schl) => exposeStil(baustoff(schl));
  const wandStil = (/** @type {string|null} */ schl) => { const s = stilVon(schl); return s === "zink" ? "rinne" : s === "ziegel" ? null : s; };
  const dachTop = stilVon(huellMaterial(materialien, "dach")) === "zink" ? "zink" : "ziegel"; // main roof: model covering, else tiles
  const gaubeMat = wandStil(gaubeMaterialModell({}, "front", materialien)) || exposeGaubeMaterial(L.gaube_material);
  /** per dormer (_idx): front and cheek look from the model, else the global one */
  const gaubeStil = (/** @type {any} */ g, /** @type {"front"|"wangen"} */ teil) => wandStil(gaubeMaterialModell(g, teil, materialien)) || gaubeMat;
  const gruppe = new THREE.Group();
  /** @type {THREE.BufferGeometry[]} */
  const geos = [];
  /** per material: positions, normals, uvs of the faces collected so far */
  const reg = /** @type {Record<string, {p: number[], n: number[], u: number[]}>} */ ({});
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  const tri = (/** @type {string} */ mk, /** @type {THREE.Vector3[]} */ ecken, /** @type {THREE.Vector3} */ n) => {
    const r = reg[mk] || (reg[mk] = { p: [], n: [], u: [] });
    for (const p of ecken) { r.p.push(p.x, p.y, p.z); r.n.push(n.x, n.y, n.z); const [u, v] = texturKoordinaten(p, n); r.u.push(u, v); }
  };
  /** Quad a-b-c-d; `weg`: a point the face looks away from. */
  const quad = (/** @type {string} */ mk, /** @type {THREE.Vector3} */ a, /** @type {THREE.Vector3} */ b, /** @type {THREE.Vector3} */ c, /** @type {THREE.Vector3} */ d, /** @type {THREE.Vector3|null} */ weg) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(_a.subVectors(c, a));
    if (n.lengthSq() < 1e-14) n.subVectors(c, a).cross(_a.subVectors(d, a));
    if (n.lengthSq() < 1e-14) return;
    n.normalize();
    if (weg && n.dot(_b.copy(a).add(b).add(c).add(d).multiplyScalar(0.25).sub(weg)) < 0) { n.negate(); const t = b; b = d; d = t; }
    tri(mk, [a, b, c], n); tri(mk, [a, c, d], n);
  };
  /** Six-sided body from 8 corners (4 bottom, 4 top, same order). `m`: one key or {bottom, top, side}. */
  const hexa = (/** @type {THREE.Vector3[]} */ v, /** @type {string|{bottom?: string, top?: string, side?: string}} */ m) => {
    const mm = typeof m === "string" ? { bottom: m, top: m, side: m } : m;
    const s = mm.side || mm.top || mm.bottom || "beton", c = new THREE.Vector3();
    v.forEach((p) => c.add(p)); c.multiplyScalar(1 / 8);
    quad(mm.bottom || s, v[0], v[1], v[2], v[3], c); quad(mm.top || s, v[4], v[5], v[6], v[7], c);
    quad(s, v[0], v[1], v[5], v[4], c); quad(s, v[1], v[2], v[6], v[5], c); quad(s, v[2], v[3], v[7], v[6], c); quad(s, v[3], v[0], v[4], v[7], c);
  };
  /** Axis-parallel box. */
  const box = (/** @type {string|{bottom?: string, top?: string, side?: string}} */ m, /** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ z0, /** @type {number} */ z1) => {
    if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0]; if (z1 < z0) [z0, z1] = [z1, z0];
    if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6 || z1 - z0 < 1e-6) return;
    hexa([V3(x0, y0, z0), V3(x1, y0, z0), V3(x1, y0, z1), V3(x0, y0, z1), V3(x0, y1, z0), V3(x1, y1, z0), V3(x1, y1, z1), V3(x0, y1, z1)], m);
  };
  /** Round bar between two points. */
  const stab = (/** @type {THREE.Vector3} */ p0, /** @type {THREE.Vector3} */ p1, /** @type {number} */ r, /** @type {string} */ mk, seg = 12) => {
    const dir = new THREE.Vector3().subVectors(p1, p0), len = dir.length();
    if (len < 1e-6) return;
    const g = new THREE.CylinderGeometry(r, r, len, seg); geos.push(g);
    const m = new THREE.Mesh(g, mat[mk]); m.castShadow = true; m.receiveShadow = true;
    m.position.copy(p0).addScaledVector(dir, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), dir.normalize());
    gruppe.add(m);
  };
  /** A ground patch that follows the terrain, `dz` above it, split into cells of at most `zelle` m. */
  const boden = (/** @type {string} */ mk, /** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ dz, zelle = 1) => {
    const nx = Math.max(1, Math.ceil((x1 - x0) / zelle)), nz = Math.max(1, Math.ceil((z1 - z0) / zelle));
    const P = (/** @type {number} */ x, /** @type {number} */ z) => V3(x, hoehe(x, z) + dz, z);
    for (let i = 0; i < nx; i += 1) for (let j = 0; j < nz; j += 1) {
      const xa = x0 + ((x1 - x0) * i) / nx, xb = x0 + ((x1 - x0) * (i + 1)) / nx, za = z0 + ((z1 - z0) * j) / nz, zb = z0 + ((z1 - z0) * (j + 1)) / nz;
      quad(mk, P(xa, za), P(xb, za), P(xb, zb), P(xa, zb), V3((xa + xb) / 2, -1000, (za + zb) / 2));
    }
  };
  /** A box standing on the terrain (hedge, wall), following it along its longer side. */
  const aufGelaende = (/** @type {string|{bottom?: string, top?: string, side?: string}} */ m, /** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1, /** @type {number} */ hgt, unten = 0.4) => {
    const laengsX = x1 - x0 >= z1 - z0, n = Math.max(1, Math.ceil((laengsX ? x1 - x0 : z1 - z0) / 1));
    for (let i = 0; i < n; i += 1) {
      const a = i / n, b = (i + 1) / n;
      const xa = laengsX ? x0 + (x1 - x0) * a : x0, xb = laengsX ? x0 + (x1 - x0) * b : x1, za = laengsX ? z0 : z0 + (z1 - z0) * a, zb = laengsX ? z1 : z0 + (z1 - z0) * b;
      const ha = hoehe(laengsX ? xa : (x0 + x1) / 2, laengsX ? (z0 + z1) / 2 : za), hb = hoehe(laengsX ? xb : (x0 + x1) / 2, laengsX ? (z0 + z1) / 2 : zb);
      const y = laengsX ? [ha, hb, hb, ha] : [ha, ha, hb, hb];
      const g = [V3(xa, 0, za), V3(xb, 0, za), V3(xb, 0, zb), V3(xa, 0, zb)];
      hexa([...g.map((p, k) => V3(p.x, y[k] - unten, p.z)), ...g.map((p, k) => V3(p.x, y[k] + hgt, p.z))], m);
    }
  };

  // ------------------------------------------------------------------ casement division (30.11.2026)
  /**
   * Posts of a window from its record: `felder` equal fields over the full height, `felder_oben` fields above the transom
   * (only with a transom). Without `felder`: 4 fields from 3.00 m, 2 from `zwei_ab_m`, else 1 — the same rule as the plan set.
   * @returns {{voll: Array<[number, number]>, oben: Array<[number, number]>}} [position along the window, bar width] in m
   */
  const teilung = (/** @type {number} */ b, /** @type {any} */ o, zwei_ab_m = 1.2) => {
    const n = Number(o?.felder) > 0 ? Math.round(Number(o.felder)) : b >= 3 ? 4 : b >= zwei_ab_m ? 2 : 1;
    const no = Number(o?.felder_oben) > 0 ? Math.round(Number(o.felder_oben)) : n;
    /** @type {Array<[number, number]>} */ const voll = [];
    /** @type {Array<[number, number]>} */ const oben = [];
    for (let i = 1; i < n; i += 1) voll.push([(b * i) / n, n === 2 && no > n ? 0.11 : 0.08]);
    for (let i = 1; i < no; i += 1) if ((i * n) % no) oben.push([(b * i) / no, 0.07]);
    return { voll, oben };
  };

  // ------------------------------------------------------------------ roof body, gutters, ridge (derived)
  let dachGebaut = false;
  let kaminGebaut = false; // W-1118-07: the chimney head was drawn here (gable roof), see `ersetzt`
  /** Musterhaus 06.12.2026: storey levels whose ceiling (and the floor above) with stair-opening reveals is drawn here, see `ersetzt` */
  const ersetzteDecken = new Set();
  let treppenGebaut = false; // Musterhaus 06.12.2026: the picture drew the stair bodies (the studio's are hidden then)
  const fp = model?.footprint || [];
  /** dormers the library accepts, with their record */
  const gaubenErg = /** @type {Array<{g: any, erg: any}>} */ (gauben.map((g) => ({ g, erg: dach && dach.ok ? gaubeBerechnen(g, model, dach, gs) : null })).filter((x) => x.erg && x.erg.ok));
  if (dach && dach.ok && dach.form === "sattel" && dach.rahmen) {
    const R = dach.rahmen, tan = Math.tan((dach.neigung_grad * Math.PI) / 180), cos = Math.cos((dach.neigung_grad * Math.PI) / 180);
    const oh = Number(L.dach?.traufueberstand_m) >= 0 ? Number(L.dach.traufueberstand_m) : DACH_BILD.traufueberstand_m;
    const og = Number(L.dach?.ortgangueberstand_m) >= 0 ? Number(L.dach.ortgangueberstand_m) : DACH_BILD.ortgangueberstand_m;
    const tv = DACH_BILD.aufbau_m / cos; // vertical thickness of the roof body
    // frame point: a along the ridge, d across (0 = ridge line … halbB = eave), y absolute; the model's roof plane is the TILE TOP
    const P = (/** @type {number} */ a, /** @type {number} */ d, /** @type {number} */ y, /** @type {number} */ s) => V3(R.mitte.x + R.u.x * a + R.v.x * d * s, y, R.mitte.z + R.u.z * a + R.v.z * d * s);
    // 4 cm above the model plane: the gable walls of the studio end exactly ON that plane and would flicker through the tiles
    const yOben = (/** @type {number} */ d) => dach.traufhoehe_m + (R.halbB_m - d) * tan + 0.04;
    const a0 = -R.halbL_m - og, a1 = R.halbL_m + og, dT = R.halbB_m + oh;
    for (const s of [1, -1]) {
      // A dormer stands free down to the wall crown: in its zone the roof starts 0.20 m below the inner end of the dormer, and
      // the gutter pauses. Zones along the ridge axis from the dormers on this side.
      const zonen = gaubenErg.map(({ erg }) => {
        const q = erg.grundriss.map((/** @type {any} */ c) => ({ a: (c.x - R.mitte.x) * R.u.x + (c.z - R.mitte.z) * R.u.z, d: ((c.x - R.mitte.x) * R.v.x + (c.z - R.mitte.z) * R.v.z) * s }));
        return { von: Math.min(...q.map((/** @type {any} */ c) => c.a)), bis: Math.max(...q.map((/** @type {any} */ c) => c.a)), dInnen: Math.min(...q.map((/** @type {any} */ c) => c.d)), diese: q.every((/** @type {any} */ c) => c.d > 0) };
      }).filter((z) => z.diese).sort((x, y) => x.von - y.von);
      const stuecke = /** @type {Array<{von: number, bis: number, dBis: number, frei: boolean}>} */ ([]);
      let lauf = a0;
      for (const z of zonen) { if (z.von > lauf) stuecke.push({ von: lauf, bis: z.von, dBis: dT, frei: true }); stuecke.push({ von: z.von, bis: z.bis, dBis: Math.max(0.3, z.dInnen + 0.2), frei: false }); lauf = z.bis; }
      if (a1 > lauf) stuecke.push({ von: lauf, bis: a1, dBis: dT, frei: true });
      const dR = dT + 0.08, yR = yOben(dT) - 0.13;
      for (const st of stuecke) {
        hexa([P(st.von, st.dBis, yOben(st.dBis) - tv, s), P(st.von, 0, yOben(0) - tv, s), P(st.bis, 0, yOben(0) - tv, s), P(st.bis, st.dBis, yOben(st.dBis) - tv, s),
          P(st.von, st.dBis, yOben(st.dBis), s), P(st.von, 0, yOben(0), s), P(st.bis, 0, yOben(0), s), P(st.bis, st.dBis, yOben(st.dBis), s)], { bottom: "untersicht", top: dachTop, side: "dachrand" });
        if (L.dach?.rinne !== false && st.frei) stab(P(st.von, dR, yR, s), P(st.bis, dR, yR, s), DACH_BILD.rinne_r_m, "rinne", 14);
      }
      if (L.dach?.rinne !== false) {
        for (const a of [-R.halbL_m + 0.3, R.halbL_m - 0.3]) {
          const dW = R.halbB_m + 0.1, fuss = P(a, dW, 0, s);
          stab(P(a, dR, yR - 0.05, s), P(a, dW, yR - 0.45, s), DACH_BILD.fallrohr_r_m, "rinne");
          stab(P(a, dW, yR - 0.45, s), V3(fuss.x, hoehe(fuss.x, fuss.z) - 0.05, fuss.z), DACH_BILD.fallrohr_r_m, "rinne");
        }
      }
    }
    stab(P(a0, 0, yOben(0) - 0.06, 1), P(a1, 0, yOben(0) - 0.06, 1), DACH_BILD.first_r_m, "dachrand", 16);
    dachGebaut = true;

    // chimney (layer): a rendered (or, with material "blech", sheet-metal clad) shaft from inside the roof to above the ridge, dark cover plate on four short posts
    const k = L.kamin;
    if (k && Number.isFinite(Number(k.x)) && Number.isFinite(Number(k.z))) {
      kaminGebaut = true;
      const b = Number(k.b_m) || 0.5, t = Number(k.t_m) || 0.5, x0 = Number(k.x) - b / 2, z0 = Number(k.z) - t / 2;
      const dQ = Math.abs((Number(k.x) - R.mitte.x) * R.v.x + (Number(k.z) - R.mitte.z) * R.v.z);
      const yFirst = yOben(0), top = yFirst + (Number(k.ueber_first_m) > 0 ? Number(k.ueber_first_m) : 0.8);
      box(k.material === "blech" ? "rinne" : "putz", x0, x0 + b, yOben(Math.min(R.halbB_m, dQ + Math.max(b, t))) - 0.4, top, z0, z0 + t);
      for (const [px, pz] of [[x0 + 0.04, z0 + 0.04], [x0 + b - 0.1, z0 + 0.04], [x0 + 0.04, z0 + t - 0.1], [x0 + b - 0.1, z0 + t - 0.1]]) box("dachrand", px, px + 0.06, top, top + 0.16, pz, pz + 0.06);
      box("dachrand", x0 - 0.06, x0 + b + 0.06, top + 0.16, top + 0.2, z0 - 0.06, z0 + t + 0.06);
    }
  }

  // Every other pitched form (hip, shed): each roof face of the model as a body of the same build-up, flush with the eaves —
  // overhang and gutters need the eave lines of the form and are drawn for gable roofs only so far.
  if (!dachGebaut && dach && dach.ok && dach.form !== "flach" && Array.isArray(dach.flaechen)) {
    for (const fl of dach.flaechen) {
      if (fl.art !== "dachflaeche" && fl.art !== "walm") continue;
      const ny = Math.max(0.2, Number(fl.normale?.y) || 1), tvF = DACH_BILD.aufbau_m / ny;
      const oben = fl.punkte3d.map((/** @type {any} */ c) => V3(c.x, c.y + 0.04, c.z)), unten = oben.map((/** @type {THREE.Vector3} */ c) => V3(c.x, c.y - tvF, c.z));
      const mitteF = oben.reduce((/** @type {THREE.Vector3} */ a, /** @type {THREE.Vector3} */ c) => a.add(c), V3(0, 0, 0)).multiplyScalar(1 / oben.length);
      const innen = V3(mitteF.x, mitteF.y - tvF / 2, mitteF.z);
      for (let i = 1; i + 1 < oben.length; i += 1) { quad(dachTop, oben[0], oben[i], oben[i + 1], oben[i + 1], innen); quad("untersicht", unten[0], unten[i], unten[i + 1], unten[i + 1], innen); }
      for (let i = 0; i < oben.length; i += 1) { const j = (i + 1) % oben.length; quad("dachrand", unten[i], unten[j], oben[j], oben[i], innen); }
    }
    dachGebaut = true;
  }

  // ------------------------------------------------------------------ dormers: roof plate with overhang, window frame (derived)
  for (const { g, erg } of gaubenErg) {
    const dFl = erg.flaechen.find((/** @type {any} */ f) => f.id === "dach");
    if (g?.typ === "zwerch") {
      // cross gable: two tiled roof bodies of the main build-up. Each face is eave point – ridge front – ridge end – valley start;
      // it gets a verge overhang in front of the facade and an eave overhang beyond its side wall (hidden inside the main roof at the valley).
      const ortgang = Number(L.dach?.ortgangueberstand_m) >= 0 ? Number(L.dach.ortgangueberstand_m) : DACH_BILD.ortgangueberstand_m; // m
      const traufe = 0.3; // m, [ASSUMED] eave overhang of the cross gable beyond its side walls
      for (const fl of erg.flaechen.filter((/** @type {any} */ f) => String(f.id).startsWith("dach"))) {
        const [e0, m0, r0, v0] = fl.punkte3d.map((/** @type {any} */ p) => V3(p.x, p.y + 0.04, p.z));
        const aus = V3(e0.x - v0.x, 0, e0.z - v0.z).normalize();                       // out of the facade
        const quer = V3(e0.x - m0.x, 0, e0.z - m0.z), halb = quer.length(); quer.normalize(); // from the ridge to the eave, horizontal
        const tanZ = halb > 1e-6 ? (m0.y - e0.y) / halb : 0;
        const tvZ = DACH_BILD.aufbau_m * Math.sqrt(1 + tanZ * tanZ);                     // vertical thickness of the roof body, m
        const runter = V3(0, -traufe * tanZ, 0);
        const oben = [e0.clone().addScaledVector(aus, ortgang).addScaledVector(quer, traufe).add(runter), m0.clone().addScaledVector(aus, ortgang), r0.clone(), v0.clone().addScaledVector(quer, traufe).add(runter)];
        hexa([...oben.map((p) => V3(p.x, p.y - tvZ, p.z)), ...oben], { bottom: "untersicht", top: dachTop, side: "dachrand" });
      }
    } else if (dFl) {
      const [f0, f1, g1, g0] = dFl.punkte3d.map((/** @type {any} */ p) => V3(p.x, p.y, p.z));
      const a = new THREE.Vector3().subVectors(f1, f0).normalize(), s = new THREE.Vector3().subVectors(g0, f0).normalize();
      const th = V3(0, 0.2, 0), vor = 0.15, seit = 0.08;
      const u = [f0.clone().addScaledVector(a, -seit).addScaledVector(s, -vor), f1.clone().addScaledVector(a, seit).addScaledVector(s, -vor), g1.clone().addScaledVector(a, seit), g0.clone().addScaledVector(a, -seit)];
      // roof covering of the shed dormer: the dormer's own choice in the building model (108-13d `dach_material`) wins, else tiles when
      // the layer asks for it, else zinc (sheet metal with "blech")
      // 115-06: a catalogue material of the model (dormer field, model default; "ziegel" = like the main roof) comes first
      const modellDach = gaubeMaterialModell(g, "dach", materialien);
      const wahl = modellDach ? (stilVon(modellDach) === "ziegel" ? "ziegel" : "zink")
        : g?.dach_material === "ziegel" || g?.dach_material === "zink" ? g.dach_material : L.gaube_dach_material;
      const gDach = wahl === "ziegel" ? (modellDach ? "ziegel" : dachTop) : wahl === "zink" ? "zink" : gaubeMat === "rinne" ? "rinne" : "zink";
      hexa([...u, ...u.map((p) => p.clone().add(th))], { bottom: "untersicht", top: gDach, side: gDach === "ziegel" ? "dachrand" : gDach });
    }
    if (dachGebaut) {
      // where the roof is left out in front of the dormer, its front continues below the roof plane down to the wall crown; the
      // cheeks only fill the roof body: their lower edge is the underside of the main roof, parallel to the slope (user 05.12.2026 —
      // before, they reached down to the wall crown and stood as dark walls in the rooms below the dormer).
      // Each wall is an outer skin in the cladding material and an inner layer of white render (rooms see plaster, not metal).
      const [f0, f1, g1, g0] = erg.grundriss.map((/** @type {any} */ c) => V3(c.x, 0, c.z));
      const D = 0.12, AUSSEN = 0.02; // m: wall thickness in the picture, of which the cladding skin [ASSUMED]
      const ri = new THREE.Vector3().subVectors(f1, f0).normalize(), ti = new THREE.Vector3().subVectors(g0, f0).normalize();
      const yK = dach.traufhoehe_m, tanN = Math.tan((dach.neigung_grad * Math.PI) / 180);
      const tvD = DACH_BILD.aufbau_m * Math.sqrt(1 + tanN * tanN); // vertical thickness of the main roof body, m
      const hoch = (/** @type {THREE.Vector3} */ q, /** @type {number} */ y) => V3(q.x, y, q.z);
      /** wall on line p→q (outer face), d0…d1 m inwards along n; lower edge yu0/yu1 and upper edge yo0/yo1 at p/q, m absolute */
      const wand = (/** @type {THREE.Vector3} */ p, /** @type {THREE.Vector3} */ q, /** @type {THREE.Vector3} */ n, /** @type {number} */ d0, /** @type {number} */ d1,
        /** @type {number} */ yu0, /** @type {number} */ yu1, /** @type {number} */ yo0, /** @type {number} */ yo1, /** @type {any} */ m) => {
        const a0 = p.clone().addScaledVector(n, d0), b0 = q.clone().addScaledVector(n, d0), a1 = p.clone().addScaledVector(n, d1), b1 = q.clone().addScaledVector(n, d1);
        hexa([hoch(a0, yu0), hoch(b0, yu1), hoch(b1, yu1), hoch(a1, yu0), hoch(a0, yo0), hoch(b0, yo1), hoch(b1, yo1), hoch(a1, yo0)], m);
      };
      // Musterhaus 06.12.2026: the floor-length window of a flush dormer runs through this strip (wall crown … roof plane), so the strip
      // stops at its jambs — before, it stood as a white panel behind the glass
      const kf = erg.buendig && erg.fenster?.kniestock ? erg.fenster.punkte3d : null;
      /** @type {Array<[THREE.Vector3, THREE.Vector3]>} */
      const frontStuecke = [];
      if (kf) {
        const s0 = (kf[0].x - f0.x) * ri.x + (kf[0].z - f0.z) * ri.z, s1 = (kf[1].x - f0.x) * ri.x + (kf[1].z - f0.z) * ri.z;
        const sa = Math.min(s0, s1), sb = Math.max(s0, s1), lang = f0.distanceTo(f1);
        if (sa > 1e-3) frontStuecke.push([f0, f0.clone().addScaledVector(ri, sa)]);
        if (lang - sb > 1e-3) frontStuecke.push([f0.clone().addScaledVector(ri, sb), f1]);
      } else frontStuecke.push([f0, f1]);
      for (const [d0, d1, innen] of /** @type {Array<[number, number, boolean]>} */ ([[0, AUSSEN, false], [AUSSEN, D, true]])) {
        for (const [pa, pb] of frontStuecke) wand(pa, pb, ti, d0, d1, yK, yK, erg.y_dach_m, erg.y_dach_m, innen ? "putz" : gaubeStil(g, "front"));
        for (const [vorn, hinten, nach] of /** @type {Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]>} */ ([[f0, g0, ri], [f1, g1, ri.clone().negate()]])) {
          // upper edge = the main roof plane, rising from the front to the inner end; lower edge = roof underside along the whole cheek, so
          // it covers the end face of the neighbouring roof body (dark band in the room when cut off at the wall crown)
          const yPlan = erg.y_dach_m + new THREE.Vector3().subVectors(hinten, vorn).length() * tanN;
          wand(vorn, hinten, nach, d0, d1, erg.y_dach_m - tvD, yPlan - tvD, erg.y_dach_m, yPlan, innen ? "putz" : gaubeStil(g, "wangen"));
        }
      }
    }
    {
      // inner lining of the dormer: the studio draws front and cheeks as single faces in the cladding (dark metal from inside,
      // but the inner walls of a dormer are plastered white). A white plaster face 3 cm inside each of them, facing the dormer room.
      const [f0, f1, , g0] = erg.grundriss.map((/** @type {any} */ c) => V3(c.x, 0, c.z));
      const ri = new THREE.Vector3().subVectors(f1, f0).normalize(), ti = new THREE.Vector3().subVectors(g0, f0).normalize();
      const nach = /** @type {Record<string, THREE.Vector3>} */ ({ front: ti, "wange-1": ri, "wange-2": ri.clone().negate() });
      for (const fl of erg.flaechen) {
        const n = nach[fl.id];
        if (!n) continue;
        const pts = fl.punkte3d.map((/** @type {any} */ p) => V3(p.x, p.y, p.z).addScaledVector(n, 0.03));
        const aussen = pts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length).addScaledVector(n, -1); // outside → normal points in
        for (let i = 1; i + 1 < pts.length; i += 1) quad("putz", pts[0], pts[i], pts[i + 1], pts[i + 1], aussen);
      }
    }
    if (erg.fenster) {
      const [w0, w1, w2] = erg.fenster.punkte3d.map((/** @type {any} */ p) => V3(p.x, p.y, p.z));
      const a = new THREE.Vector3().subVectors(w1, w0), b = a.length(); a.normalize();
      const aus = V3(erg.frontLinie[0].x - erg.grundriss[3].x, 0, erg.frontLinie[0].z - erg.grundriss[3].z).normalize();
      // The dormer window sits in the dormer: from the wall crown (roof body drawn) or from the roof plane upwards (user 05.12.2026 — a
      // floor-length casement drawn down to its sill hung below the dormer, over the eave).
      // Musterhaus 06.12.2026: a FLUSH dormer whose window reaches into the knee wall (gaubeBerechnen.fenster.kniestock) is the exception —
      // the studio cuts that part into the hull wall (gaubenHuellOeffnungen) and the picture leaves it out of the hull windows, so the
      // casement starts on the floor here: one floor-length element whose transom (0.90 m, fixed fall-protecting lower light,
      // DIN 18008-4) is measured from the floor. Clipped at the wall crown, the knee-wall part stayed an open hole without glass and
      // the transom sat 0.90 m above the crown.
      const knie = Boolean(erg.buendig && erg.fenster.kniestock);
      const yu = knie ? w0.y : Math.max(w0.y, (dachGebaut ? dach.traufhoehe_m : erg.y_dach_m) + 0.04), yo = w2.y, fw = 0.065;
      /** frame bar from s0…s1 along the front and y0…y1, 3 … 9 cm in front of the pane */
      const riegel = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ y0, /** @type {number} */ y1) => {
        const p = (/** @type {number} */ sv, /** @type {number} */ t, /** @type {number} */ y) => V3(w0.x + a.x * sv + aus.x * t, y, w0.z + a.z * sv + aus.z * t);
        hexa([p(s0, 0.03, y0), p(s1, 0.03, y0), p(s1, 0.09, y0), p(s0, 0.09, y0), p(s0, 0.03, y1), p(s1, 0.03, y1), p(s1, 0.09, y1), p(s0, 0.09, y1)], "rahmen");
      };
      // casement posts from the record (teilung); floor-length: fixed lower light up to 0.90 m (or `riegel_m`) as fall protection
      const gf = g?.fenster || {};
      const tr = Number(gf.riegel_m) > 0 ? Number(gf.riegel_m) : Number(erg.fenster.bruestung_m) < 0.05 && yo - yu > 1.4 ? 0.9 : null;
      // Musterhaus 15.12.2026: an explicit division (teilung_u_m) is the model's (gauben.fensterTeilungen), not the picture's default rule
      // — and so are the automatic posts where an inner wall meets the window (gaubenAutoTeilung; finding A-9). `felder` stays with the
      // picture's rule, which also knows felder_oben.
      const ausModell = (gf.teilung_u_m != null && gf.teilung_u_m !== "") || erg.fenster.teilung_quelle === "auto";
      const pb = erg.fenster.pfosten_breite_m;
      // Musterhaus 23.12.2026: a wide post is wall between separate windows (facade below the wall crown, dormer front above) — every field
      // then gets its own frame, transom and pane; a casement bar stays inside the one frame
      const einzeln = ausModell ? gaubenEinzelfenster(erg.fenster, gf) : [];
      const wandPfosten = einzeln.length > 0;
      const tg = wandPfosten ? { voll: [], oben: [] } : ausModell ? { voll: erg.fenster.teilungen_m.map((/** @type {number} */ p) => /** @type {[number, number]} */ ([p, pb])), oben: [] } : teilung(b, gf);
      const kanten = wandPfosten ? einzeln.flatMap((f) => [f.u0_m, f.u1_m]) : [0, b];
      if (wandPfosten) {
        const yKrone = knie && erg.fenster.kniestock ? Math.min(erg.fenster.kniestock.oben_m, yo) : yu;
        const pfeiler = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ t0, /** @type {number} */ t1, /** @type {number} */ y0, /** @type {number} */ y1, /** @type {string} */ mk) => {
          if (y1 - y0 < 0.01) return;
          const p = (/** @type {number} */ sv, /** @type {number} */ t, /** @type {number} */ y) => V3(w0.x + a.x * sv + aus.x * t, y, w0.z + a.z * sv + aus.z * t);
          hexa([p(s0, t0, y0), p(s1, t0, y0), p(s1, t1, y0), p(s0, t1, y0), p(s0, t0, y1), p(s1, t0, y1), p(s1, t1, y1), p(s0, t1, y1)], mk);
        };
        for (let k = 1; k + 1 < kanten.length; k += 2) {
          pfeiler(kanten[k], kanten[k + 1], -0.3, 0, yu, yKrone, "putz");
          pfeiler(kanten[k], kanten[k + 1], -0.03, 0.06, yKrone, yo, gaubeStil(g, "front"));
          pfeiler(kanten[k], kanten[k + 1], -0.3, -0.03, yKrone, yo, "putz"); // the room side
        }
      }
      const gp = (/** @type {number} */ sv, /** @type {number} */ y) => V3(w0.x + a.x * sv + aus.x * 0.05, y, w0.z + a.z * sv + aus.z * 0.05);
      for (let k = 0; k + 1 < kanten.length; k += 2) {
        const s0 = kanten[k], s1 = kanten[k + 1];
        riegel(s0, s0 + fw, yu, yo); riegel(s1 - fw, s1, yu, yo); riegel(s0 + fw, s1 - fw, yu, yu + fw); riegel(s0 + fw, s1 - fw, yo - fw, yo);
        if (tr != null) riegel(s0 + fw, s1 - fw, yu + tr - 0.035, yu + tr + 0.035);
        quad("glas", gp(s0 + fw, yu + fw), gp(s1 - fw, yu + fw), gp(s1 - fw, yo - fw), gp(s0 + fw, yo - fw), null);
      }
      for (const [sv, w] of tg.voll) riegel(sv - w / 2, sv + w / 2, yu + fw, yo - fw);
      if (tr != null) for (const sv of einzeln.flatMap((f) => f.fluegel_m)) riegel(sv - 0.04, sv + 0.04, yu + tr + 0.035, yo - fw);
      if (tr != null) for (const [sv, w] of tg.oben) riegel(sv - w / 2, sv + w / 2, yu + tr + 0.035, yo - fw);
    }
  }

  // ------------------------------------------------------------------ windows of the hull (derived): frame, one casement post from
  // 1.20 m width (basement from 2.00 m), pane, outer sill. The studio draws its own glazing by window type for working on the
  // model; the picture shows the calm casement of a presentation.
  for (const o of envOpenings) {
    if (o?.kind !== "window") continue;
    const kante = huellKante(fp, Number(o.edge) || 0);
    if (!kante) continue;
    const b = Number(o.width) || 1, h = Number(o.height) || 1.2, um = Number(o.u) || 0, lvl = Number(o.level) || 0, sill = Number(o.sill) || 0;
    // `y_unten_m`: lower edge of the hole as the studio cuts it (absolute); else storey elevation + stored sill
    const y0 = Number.isFinite(Number(o.y_unten_m)) ? Number(o.y_unten_m) : elevationOf(lvl, gs) + sill;
    const p = (/** @type {number} */ sv, /** @type {number} */ t, /** @type {number} */ y) => V3(kante.a.x + kante.e.x * (um - b / 2 + sv) - kante.aussen.x * t, y, kante.a.z + kante.e.z * (um - b / 2 + sv) - kante.aussen.z * t);
    const teil = (/** @type {string} */ mk, /** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ ya, /** @type {number} */ yb, /** @type {number} */ t0, /** @type {number} */ t1) =>
      hexa([p(s0, t0, ya), p(s1, t0, ya), p(s1, t1, ya), p(s0, t1, ya), p(s0, t0, yb), p(s1, t0, yb), p(s1, t1, yb), p(s0, t1, yb)], mk);
    const fw = 0.065, y1 = y0 + h;
    teil("rahmen", 0, fw, y0, y1, 0.12, 0.2); teil("rahmen", b - fw, b, y0, y1, 0.12, 0.2); teil("rahmen", fw, b - fw, y0, y0 + fw, 0.12, 0.2); teil("rahmen", fw, b - fw, y1 - fw, y1, 0.12, 0.2);
    const tg = teilung(b, o, lvl < 0 ? 2 : 1.2);
    for (const [sv, w] of tg.voll) teil("rahmen", sv - w / 2, sv + w / 2, y0 + fw, y1 - fw, 0.12, 0.2);
    // 108-04 / 124-10: transom of a fall-protecting fixed lower glazing (`riegel_m` above the opening bottom, from the studio's hull list)
    const riegel = Number(o.riegel_m);
    if (o.riegel_m != null && Number.isFinite(riegel) && riegel > fw && riegel < h - fw) {
      teil("rahmen", fw, b - fw, y0 + riegel - 0.035, y0 + riegel + 0.035, 0.12, 0.2);
      for (const [sv, w] of tg.oben) teil("rahmen", sv - w / 2, sv + w / 2, y0 + riegel + 0.035, y1 - fw, 0.12, 0.2);
    }
    // Musterhaus 06.12.2026: a frosted pane (opening field glas_art "satiniert", stair windows) — milky, no view through
    quad(o.glas_art === "satiniert" ? "satiniert" : "glas", p(fw - 0.01, 0.16, y0 + fw - 0.01), p(b - fw + 0.01, 0.16, y0 + fw - 0.01), p(b - fw + 0.01, 0.16, y1 - fw + 0.01), p(fw - 0.01, 0.16, y1 - fw + 0.01), null);
    if (sill > 0.05) teil("rahmen", 0, b, y0 - 0.015, y0 + 0.02, -0.05, 0.125); // outer sill, 5 cm proud of the wall
  }

  // ------------------------------------------------------------------ door leaves of the hull doors (derived)
  for (const o of envOpenings) {
    if (o?.kind !== "door") continue;
    const kante = huellKante(fp, Number(o.edge) || 0);
    if (!kante) continue;
    const b = Number(o.width) || 1.1, h = Number(o.height) || 2.1, um = Number(o.u) || 0;
    const y0 = Number.isFinite(Number(o.y_unten_m)) ? Number(o.y_unten_m) : elevationOf(Number(o.level) || 0, gs) + (Number(o.sill) || 0);
    // door frame point: s along the edge from the door's left reveal, t INTO the wall from its outer face, y
    const p = (/** @type {number} */ sv, /** @type {number} */ t, /** @type {number} */ y) => V3(kante.a.x + kante.e.x * (um - b / 2 + sv) - kante.aussen.x * t, y, kante.a.z + kante.e.z * (um - b / 2 + sv) - kante.aussen.z * t);
    const teil = (/** @type {string} */ mk, /** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ ya, /** @type {number} */ yb, /** @type {number} */ t0, /** @type {number} */ t1) =>
      hexa([p(s0, t0, ya), p(s1, t0, ya), p(s1, t1, ya), p(s0, t1, ya), p(s0, t0, yb), p(s1, t0, yb), p(s1, t1, yb), p(s0, t1, yb)], mk);
    const fw = 0.065, la = fw + 0.004, lb = b - fw - 0.004, lz0 = y0 + 0.01, lz1 = y0 + h - fw - 0.004;
    teil("rahmen", 0, fw, y0, y0 + h, 0.12, 0.2); teil("rahmen", b - fw, b, y0, y0 + h, 0.12, 0.2); teil("rahmen", fw, b - fw, y0 + h - fw, y0 + h, 0.12, 0.2);
    const gA = la + 0.13, gB = la + 0.29, gz0 = lz0 + 0.22, gz1 = lz1 - 0.22; // narrow glass strip beside the lock side
    teil("tuer", la, gA, lz0, lz1, 0.13, 0.19); teil("tuer", gB, lb, lz0, lz1, 0.13, 0.19); teil("tuer", gA, gB, lz0, gz0, 0.13, 0.19); teil("tuer", gA, gB, gz1, lz1, 0.13, 0.19);
    teil("glas", gA, gB, gz0, gz1, 0.155, 0.165);
    const hs = lb - 0.1; // bar handle on stand-offs
    teil("edelstahl", hs - 0.012, hs + 0.012, y0 + 0.55, y0 + 1.65, 0.05, 0.075);
    teil("edelstahl", hs - 0.01, hs + 0.01, y0 + 0.72, y0 + 0.745, 0.075, 0.13); teil("edelstahl", hs - 0.01, hs + 0.01, y0 + 1.455, y0 + 1.48, 0.075, 0.13);
  }

  // ------------------------------------------------------------------ outside stairs with landing and railing (layer)
  for (const t of Array.isArray(L.aussentreppen) ? L.aussentreppen : []) {
    const kante = huellKante(fp, Number(t.edge) || 0);
    if (!kante) continue;
    const u0 = Math.min(Number(t.u_von_m), Number(t.u_bis_m)), u1 = Math.max(Number(t.u_von_m), Number(t.u_bis_m));
    if (!(u1 - u0 > 0.5)) continue;
    const pod = Number(t.podest_tiefe_m) > 0 ? Number(t.podest_tiefe_m) : AUSSENTREPPE_STANDARD.podest_tiefe_m;
    const auf = Number(t.auftritt_m) > 0 ? Number(t.auftritt_m) : AUSSENTREPPE_STANDARD.auftritt_m;
    const oben = elevationOf(Number(t.level) || 0, gs) - 0.005;
    // plan point: s along the edge, d outwards from the wall face
    const xz = (/** @type {number} */ sv, /** @type {number} */ d) => ({ x: kante.a.x + kante.e.x * sv + kante.aussen.x * d, z: kante.a.z + kante.e.z * sv + kante.aussen.z * d });
    const P = (/** @type {number} */ sv, /** @type {number} */ d, /** @type {number} */ y) => { const q = xz(sv, d); return V3(q.x, y, q.z); };
    // the foot is where the last tread meets the ground: iterate once from the ground at the landing edge
    const um = (u0 + u1) / 2;
    let { stufen, steigung_m: st } = aussentreppeStufen(oben - hoehe(xz(um, pod).x, xz(um, pod).z), Number(t.steigung_m) || AUSSENTREPPE_STANDARD.steigung_m);
    const fussD = pod + (stufen - 1) * auf, gFuss = hoehe(xz(um, fussD).x, xz(um, fussD).z);
    ({ stufen, steigung_m: st } = aussentreppeStufen(oben - gFuss, Number(t.steigung_m) || AUSSENTREPPE_STANDARD.steigung_m));
    const stein = { top: "stein", side: "steinrand", bottom: "steinrand" };
    const koerper = (/** @type {number} */ d0, /** @type {number} */ d1, /** @type {number} */ yb, /** @type {number} */ yt) =>
      hexa([P(u0, d0, yb), P(u1, d0, yb), P(u1, d1, yb), P(u0, d1, yb), P(u0, d0, yt), P(u1, d0, yt), P(u1, d1, yt), P(u0, d1, yt)], stein);
    koerper(0, pod, gFuss - 0.2, oben);
    for (let i = 1; i < stufen; i += 1) koerper(pod + (i - 1) * auf, pod + i * auf, gFuss - 0.2, oben - i * st); // tread i below the landing
    if (t.gelaender !== false) {
      const ende = pod + (stufen - 1) * auf;
      for (const sv of [u0 + 0.04, u1 - 0.04]) {
        /** @type {Array<[number, number]>} */
        const pts = [[0.05, oben], [pod, oben], [pod + auf, oben - st], [Math.max(pod + auf, ende - 0.05), oben - (stufen - 1) * st]];
        for (let i = 0; i < pts.length - 1; i += 1) {
          const [da, ya] = pts[i], [db, yb] = pts[i + 1], n = Math.max(1, Math.round(Math.abs(db - da) / 0.12));
          for (let j = 0; j <= n; j += 1) {
            const f = j / n, d = da + (db - da) * f, y = ya + (yb - ya) * f, pf = j === 0 || j === n ? 0.02 : 0.006;
            hexa([P(sv - pf, d - 0.02, y), P(sv + pf, d - 0.02, y), P(sv + pf, d + 0.02, y), P(sv - pf, d + 0.02, y),
              P(sv - pf, d - 0.02, y + 1), P(sv + pf, d - 0.02, y + 1), P(sv + pf, d + 0.02, y + 1), P(sv - pf, d + 0.02, y + 1)], "rahmen");
          }
          stab(P(sv, da, ya + AUSSENTREPPE_STANDARD.gelaender_m), P(sv, db, yb + AUSSENTREPPE_STANDARD.gelaender_m), 0.022, "rahmen", 10);
          stab(P(sv, da, ya + 0.1), P(sv, db, yb + 0.1), 0.012, "rahmen", 8);
        }
      }
    }
  }

  // ------------------------------------------------------------------ surroundings (layer)
  const U = L.umfeld || {};
  /** leaves of all crowns, drawn as one instanced mesh */
  const blaetter = /** @type {Array<{p: THREE.Vector3, n: THREE.Vector3, s: number, col: THREE.Color, rot: number}>} */ ([]);
  const krone = (/** @type {THREE.Vector3} */ c, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {number} */ rz, /** @type {number} */ anzahl, /** @type {number} */ karte, /** @type {string[]} */ farben, /** @type {() => number} */ R) => {
    // finer and denser than the leaf cards of the renderings so far: 1.7 times the cards at 0.78 of their size
    anzahl = Math.round(anzahl * 1.7); karte *= 0.78;
    for (let i = 0; i < anzahl; i += 1) {
      const u = R(), th = R() * Math.PI * 2, ph = Math.acos(2 * R() - 1);
      const dir = V3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)), r = 0.45 + 0.55 * u ** 0.35;
      const col = new THREE.Color(farben[Math.floor(R() * farben.length)]);
      col.offsetHSL((R() - 0.5) * 0.03, (R() - 0.5) * 0.1, (R() - 0.5) * 0.16 + dir.y * 0.05); // leaf by leaf lighter and darker: a crown with depth
      blaetter.push({ p: V3(c.x + dir.x * rx * r, c.y + dir.y * ry * r, c.z + dir.z * rz * r), n: dir.clone().add(V3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(1.6)).normalize(), s: karte * (0.7 + 0.6 * R()), col, rot: R() * Math.PI * 2 });
    }
  };
  const GRUEN = ["#4F6E34", "#5D7E3C", "#6A8C45", "#7B9C50", "#587A3A"];
  const baum = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ hgt, /** @type {number} */ cr, /** @type {number} */ seed) => {
    const R = zufall(seed), g0 = hoehe(x, z);
    stab(V3(x, g0 - 0.1, z), V3(x, g0 + hgt * 0.55, z), 0.14 + hgt * 0.008, "rinde", 10);
    for (let i = 0; i < 4; i += 1) {
      const a = R() * Math.PI * 2, von = V3(x, g0 + hgt * (0.35 + R() * 0.2), z);
      stab(von, von.clone().add(V3(Math.cos(a) * cr * 0.55, hgt * 0.25, Math.sin(a) * cr * 0.55)), 0.06, "rinde", 7);
    }
    const cc = V3(x, g0 + hgt - cr * 0.95, z);
    krone(cc, cr, cr * 0.95, cr, Math.round((260 * cr * cr) / 4) + 250, 0.75, GRUEN, R);
    for (let i = 0; i < 4; i += 1) krone(cc.clone().add(V3((R() - 0.5) * cr, (R() - 0.3) * cr * 0.6, (R() - 0.5) * cr)), cr * 0.55, cr * 0.5, cr * 0.55, 140, 0.7, GRUEN, R);
  };
  const DECKE = /** @type {Record<string, [string, number]>} */ ({ asphalt: ["asphalt", 0.006], gehweg: ["gehweg", 0.012], pflaster: ["pflaster", 0.012], kies: ["kies", 0.008], terrasse: ["stein", 0.03] });
  for (const f of Array.isArray(U.flaechen) ? U.flaechen : []) {
    const d = DECKE[f.art], x0 = Math.min(f.x0, f.x1), x1 = Math.max(f.x0, f.x1), z0 = Math.min(f.z0, f.z1), z1 = Math.max(f.z0, f.z1);
    if (!d) continue;
    // a surface with its own level (terrace) is a slab with a visible edge; every other one follows the terrain
    // its edge reaches 0.15 m below the lowest terrain along its outline (sampled every ~1 m), so it never floats over a slope
    if (f.oberkante_m != null && Number.isFinite(Number(f.oberkante_m))) {
      let tief = Number(f.oberkante_m) - 0.45;
      const nx = Math.max(1, Math.ceil(x1 - x0)), nz = Math.max(1, Math.ceil(z1 - z0));
      for (let i = 0; i <= nx; i += 1) for (const z of [z0, z1]) tief = Math.min(tief, hoehe(x0 + ((x1 - x0) * i) / nx, z) - 0.15);
      for (let i = 0; i <= nz; i += 1) for (const x of [x0, x1]) tief = Math.min(tief, hoehe(x, z0 + ((z1 - z0) * i) / nz) - 0.15);
      box({ top: d[0], side: "steinrand", bottom: "steinrand" }, x0, x1, tief, Number(f.oberkante_m), z0, z1);
    }
    else boden(d[0], x0, x1, z0, z1, d[1]);
  }
  // planters with a shrub, seating groups (table with four chairs) — furniture of the picture, [ASSUMED] sizes
  (Array.isArray(U.kuebel) ? U.kuebel : []).forEach((/** @type {any} */ k, /** @type {number} */ i) => {
    const b = Number(k.b_m) || 0.55, h = Number(k.hoehe_m) || 0.55, y = k.y_m != null && Number.isFinite(Number(k.y_m)) ? Number(k.y_m) : hoehe(Number(k.x), Number(k.z));
    box("stahl", Number(k.x) - b / 2, Number(k.x) + b / 2, y, y + h, Number(k.z) - b / 2, Number(k.z) + b / 2);
    krone(V3(Number(k.x), y + h + 0.45, Number(k.z)), 0.38, 0.5, 0.38, 80, 0.38, ["#4C6B35", "#5E7F42", "#6E8E4C"], zufall(700 + i));
  });
  for (const g of Array.isArray(U.sitzgruppen) ? U.sitzgruppen : []) {
    const x = Number(g.x), z = Number(g.z), y = g.y_m != null && Number.isFinite(Number(g.y_m)) ? Number(g.y_m) : hoehe(x, z), laengsX = g.laengs === "x";
    const tb = laengsX ? [0.8, 0.45] : [0.45, 0.8]; // half sizes of the table top
    box("untersicht", x - tb[0], x + tb[0], y + 0.71, y + 0.74, z - tb[1], z + tb[1]);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box("stahl", x + sx * (tb[0] - 0.06) - 0.02, x + sx * (tb[0] - 0.06) + 0.02, y, y + 0.71, z + sz * (tb[1] - 0.06) - 0.02, z + sz * (tb[1] - 0.06) + 0.02);
    for (const [sa, sq] of [[-0.4, -1], [0.4, -1], [-0.4, 1], [0.4, 1]]) {
      const cx = laengsX ? x + sa : x + sq * (tb[0] + 0.3), cz = laengsX ? z + sq * (tb[1] + 0.3) : z + sa;
      box("stahl", cx - 0.23, cx + 0.23, y + 0.4, y + 0.44, cz - 0.23, cz + 0.23);
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box("stahl", cx + lx * 0.2 - 0.015, cx + lx * 0.2 + 0.015, y, y + 0.4, cz + lz * 0.2 - 0.015, cz + lz * 0.2 + 0.015);
      if (laengsX) box("stahl", cx - 0.23, cx + 0.23, y + 0.44, y + 0.82, cz + sq * 0.2, cz + sq * 0.23); else box("stahl", cx + sq * 0.2, cx + sq * 0.23, y + 0.44, y + 0.82, cz - 0.23, cz + 0.23);
    }
  }
  for (const b of Array.isArray(U.bordsteine) ? U.bordsteine : []) aufGelaende("bordstein", Math.min(b.x0, b.x1), Math.max(b.x0, b.x1), Math.min(b.z0, b.z1), Math.max(b.z0, b.z1), 0.1, 0.25);
  for (const h of Array.isArray(U.hecken) ? U.hecken : []) aufGelaende("hecke", Math.min(h.x0, h.x1), Math.max(h.x0, h.x1), Math.min(h.z0, h.z1), Math.max(h.z0, h.z1), Number(h.hoehe_m) || 1.6);
  for (const m of Array.isArray(U.mauern) ? U.mauern : []) aufGelaende({ side: "naturstein", top: "bordstein", bottom: "naturstein" }, Math.min(m.x0, m.x1), Math.max(m.x0, m.x1), Math.min(m.z0, m.z1), Math.max(m.z0, m.z1), Number(m.hoehe_m) || 0.7, 0.9);
  // privacy screens (at the end of a raised terrace they also keep people from falling off the edge): timber slat screen
  // along the longer side of the rectangle — posts 9 × 9 cm every <= 1.80 m, horizontal slats 9 cm with 2 cm gaps up to hoehe_m above
  // y_m (terrace top) or the highest ground under it; also the fall protection at the edge (>= 0.90 m, DIN 18065 / BayBO Art. 36 as
  // for railings) [ASSUMED sizes, no product chosen]
  for (const sc of Array.isArray(U.sichtschutz) ? U.sichtschutz : []) {
    const x0 = Math.min(sc.x0, sc.x1), x1 = Math.max(sc.x0, sc.x1), z0 = Math.min(sc.z0, sc.z1), z1 = Math.max(sc.z0, sc.z1);
    const y0 = sc.y_m != null && Number.isFinite(Number(sc.y_m)) ? Number(sc.y_m) : Math.max(hoehe(x0, z0), hoehe(x1, z0), hoehe(x0, z1), hoehe(x1, z1));
    const h = Math.max(0.9, Number(sc.hoehe_m) || 1.8), laengsX = x1 - x0 >= z1 - z0, lang = laengsX ? x1 - x0 : z1 - z0, p = 0.09;
    const n = Math.max(1, Math.ceil(lang / 1.8)), a0 = laengsX ? x0 : z0, q0 = laengsX ? (z0 + z1) / 2 : (x0 + x1) / 2;
    const stueck = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ ya, /** @type {number} */ yb, /** @type {number} */ d) =>
      laengsX ? box("holz", s0, s1, ya, yb, q0 - d / 2, q0 + d / 2) : box("holz", q0 - d / 2, q0 + d / 2, ya, yb, s0, s1);
    // material "trespa": closed HPL panels (Trespa-like) in anthracite between aluminium posts, 8 mm joints at the posts
    // (matches a dark roof); default: timber slats
    if (sc.material === "trespa") {
      const stk = (/** @type {string} */ mk, /** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ ya, /** @type {number} */ yb, /** @type {number} */ d) =>
        laengsX ? box(mk, s0, s1, ya, yb, q0 - d / 2, q0 + d / 2) : box(mk, q0 - d / 2, q0 + d / 2, ya, yb, s0, s1);
      const pf = 0.06;
      for (let i = 0; i <= n; i += 1) { const s_ = a0 + ((lang - pf) * i) / n; stk("dachrand", s_, s_ + pf, y0 - 0.05, y0 + h, pf); }
      for (let i = 0; i < n; i += 1) { const sa = a0 + ((lang - pf) * i) / n + pf + 0.004, sb = a0 + ((lang - pf) * (i + 1)) / n - 0.004; stk("trespa", sa, sb, y0 + 0.05, y0 + h - 0.02, 0.01); }
      continue;
    }
    for (let i = 0; i <= n; i += 1) { const s_ = a0 + ((lang - p) * i) / n; stueck(s_, s_ + p, y0 - 0.05, y0 + h, p); }
    for (let yy = y0 + 0.04; yy + 0.09 <= y0 + h + 1e-6; yy += 0.11) stueck(a0, a0 + lang, yy, yy + 0.09, 0.024);
  }
  // carports (30.11.2026): timber posts 0.12 m square at the corners and every <= 3 m on the long sides, roof plate 0.20 m with
  // 0.15 m overhang and a dark edge; the drawing sizes are [ASSUMED] (no product chosen)
  for (const c of Array.isArray(U.carports) ? U.carports : []) {
    const x0 = Math.min(c.x0, c.x1), x1 = Math.max(c.x0, c.x1), z0 = Math.min(c.z0, c.z1), z1 = Math.max(c.z0, c.z1);
    const oben = Math.max(hoehe(x0, z0), hoehe(x1, z0), hoehe(x0, z1), hoehe(x1, z1)) + (Number(c.hoehe_m) || 2.6), p = 0.12, ue = 0.15;
    const nx = Math.max(1, Math.ceil((x1 - x0) / 3)), nz = Math.max(1, Math.ceil((z1 - z0) / 3));
    for (let i = 0; i <= nx; i += 1) for (let k = 0; k <= nz; k += 1) {
      if (i > 0 && i < nx && k > 0 && k < nz) continue;   // posts on the outline only
      const px = x0 + ((x1 - x0 - p) * i) / nx, pz = z0 + ((z1 - z0 - p) * k) / nz;
      box("holz", px, px + p, hoehe(px + p / 2, pz + p / 2) - 0.05, oben - 0.2, pz, pz + p);
    }
    box({ bottom: "holz", top: "dachrand", side: "dachrand" }, x0 - ue, x1 + ue, oben - 0.2, oben, z0 - ue, z1 + ue);
  }
  for (const b of Array.isArray(U.baeume) ? U.baeume : []) baum(Number(b.x), Number(b.z), Number(b.hoehe_m) || 9, Number(b.krone_m) || 3.2, Number(b.seed) || 101);
  (Array.isArray(U.straeucher) ? U.straeucher : []).forEach((/** @type {any} */ s, /** @type {number} */ i) => {
    const r = Number(s.r_m) || 0.5, hg = Number(s.hoehe_m) || 0.9;
    krone(V3(Number(s.x), hoehe(Number(s.x), Number(s.z)) + hg * 0.5, Number(s.z)), r, hg * 0.55, r, Math.round(120 * r * r) + 60, 0.38, ["#4C6B35", "#5E7F42", "#6E8E4C"], zufall(Number(s.seed) || 300 + i));
  });
  if (U.baumring && Number(U.baumring.anzahl) > 0) {
    const B = U.baumring, R = zufall(777), frei = Array.isArray(B.frei) ? B.frei : [];
    for (let i = 0; i < Number(B.anzahl); i += 1) {
      const a = R() * Math.PI * 2, rr = Number(B.r_min_m) + R() * (Number(B.r_max_m) - Number(B.r_min_m)), x = Number(B.x) + Math.cos(a) * rr, z = Number(B.z) + Math.sin(a) * rr;
      const h = 8 + R() * 6, c = 2.8 + R() * 1.6;
      if (frei.some((/** @type {any} */ f) => x > Math.min(f.x0, f.x1) && x < Math.max(f.x0, f.x1) && z > Math.min(f.z0, f.z1) && z < Math.max(f.z0, f.z1))) continue;
      baum(x, z, h, c, 1000 + i);
    }
  }
  for (const n of Array.isArray(U.nachbarn) ? U.nachbarn : []) {
    const x0 = Math.min(n.x0, n.x1), x1 = Math.max(n.x0, n.x1), z0 = Math.min(n.z0, n.z1), z1 = Math.max(n.z0, n.z1);
    const g0 = hoehe((x0 + x1) / 2, (z0 + z1) / 2), eh = Number(n.traufe_m) || 4.1, tn = Math.tan(((Number(n.neigung_grad) || 40) * Math.PI) / 180), dm = n.dach === "grau" ? "nachbardachGrau" : "nachbardachRot";
    box("nachbar", x0, x1, g0 + 0.3, g0 + eh, z0, z1); box("sockel", x0, x1, g0 - 1.3, g0 + 0.3, z0, z1);
    const firstX = n.first === "x"; // ridge along x: the faces fall towards ±z
    const halb = (firstX ? z1 - z0 : x1 - x0) / 2, rh = halb * tn, ym = g0 + eh + rh, ya = g0 + eh - 0.5 * tn;
    for (const s of [1, -1]) {
      // eave line 0.5 m outside the wall, ridge line in the middle, gables 0.3 m over
      const E = (/** @type {number} */ l, /** @type {boolean} */ first, /** @type {number} */ y) => firstX
        ? V3(l, y, first ? (z0 + z1) / 2 : (s > 0 ? z1 + 0.5 : z0 - 0.5)) : V3(first ? (x0 + x1) / 2 : (s > 0 ? x1 + 0.5 : x0 - 0.5), y, l);
      const l0 = (firstX ? x0 : z0) - 0.3, l1 = (firstX ? x1 : z1) + 0.3;
      hexa([E(l0, false, ya), E(l0, true, ym), E(l1, true, ym), E(l1, false, ya), E(l0, false, ya + 0.3), E(l0, true, ym + 0.3), E(l1, true, ym + 0.3), E(l1, false, ya + 0.3)], dm);
    }
    // gable triangles and a few windows as dark panes in light frames
    for (const l of firstX ? [x0, x1] : [z0, z1]) {
      const G = (/** @type {number} */ q, /** @type {number} */ y) => (firstX ? V3(l, y, q) : V3(q, y, l));
      const q0 = firstX ? z0 : x0, q1 = firstX ? z1 : x1;
      quad("nachbar", G(q0, g0 + eh), G(q1, g0 + eh), G((q0 + q1) / 2, ym), G((q0 + q1) / 2, ym), firstX ? V3((x0 + x1) / 2, g0 + eh, (z0 + z1) / 2) : V3((x0 + x1) / 2, g0 + eh, (z0 + z1) / 2));
      const aus = l === (firstX ? x0 : z0) ? -1 : 1;
      for (const [qa, qb] of [[q0 + 1.5, q0 + 2.7], [q1 - 2.7, q1 - 1.5]]) for (const [yb, yt] of [[0.9, 2.2], [3.6, 4.6]]) {
        const lf = l + aus * 0.03, lg = l + aus * 0.04;
        if (firstX) { box("nachbarrahmen", Math.min(l, lf), Math.max(l, lf), g0 + yb - 0.06, g0 + yt + 0.06, qa - 0.06, qb + 0.06); box("nachbarfenster", Math.min(l, lg), Math.max(l, lg), g0 + yb, g0 + yt, qa, qb); }
        else { box("nachbarrahmen", qa - 0.06, qb + 0.06, g0 + yb - 0.06, g0 + yt + 0.06, Math.min(l, lf), Math.max(l, lf)); box("nachbarfenster", qa, qb, g0 + yb, g0 + yt, Math.min(l, lg), Math.max(l, lg)); }
      }
    }
  }

  // ------------------------------------------------------------------ interior (derived): floors and ceilings, furniture
  // The hull slabs are left out of the picture (see `ersetzt`), so each storey gets a floor and — below another storey — a
  // ceiling inside the hull walls. [ASSUMED] 0.36 m inset (hull wall), oak floor above ground, screed in a basement; the stair
  // opening is cut since 05.12.2026. Where the hull slabs are inset (slab-edge shell), floor and ceiling lie on the slab faces
  // (deckenLage: a slab "unten" stands ON its plane, "oben" hangs below it; since 06.12.2026 the slab itself is left out of the
  // picture below the top storey, see `ersetzt`) — else the grey slab covered the oak floor
  // or the white ceiling (user 30.11.2026, exposé picture "Wohnen"). Without such a slab: 0.30 m slab and floor build-up [ASSUMED].
  if (fp.length >= 3 && Array.isArray(model?.storeys)) {
    const n = fp.length, kanten = fp.map((/** @type {any} */ _, /** @type {number} */ i) => huellKante(fp, i));
    if (kanten.every(Boolean)) {
      // inset corner i = intersection of the two inward-shifted edges meeting there
      const ring = fp.map((/** @type {any} */ c, /** @type {number} */ i) => {
        const k0 = /** @type {any} */ (kanten[(i + n - 1) % n]), k1 = /** @type {any} */ (kanten[i]), e = 0.36;
        const det = k0.aussen.x * k1.aussen.z - k0.aussen.z * k1.aussen.x;
        if (Math.abs(det) < 1e-6) return { x: c.x - k1.aussen.x * e, z: c.z - k1.aussen.z * e };
        const r0 = k0.aussen.x * c.x + k0.aussen.z * c.z - e, r1 = k1.aussen.x * c.x + k1.aussen.z * c.z - e;
        return { x: (r0 * k1.aussen.z - r1 * k0.aussen.z) / det, z: (k0.aussen.x * r1 - k1.aussen.x * r0) / det };
      });
      // inner face of the above-ground hull wall, m inside the footprint edge: its thickness when the hull is drawn from a reference
      // line (huelle_bezug "outside" — the usual case, [ASSUMED] for "inside" too), half of it on the centre line; 0.36 without walls.
      // The basement lining and the hull reveal at a stair opening must be flush with it: on the 0.36 ring they stood 4 cm in front of
      // a 0.40 ground-floor wall — a step and a shadow line at the slab
      const hw = (Array.isArray(model.walls) ? model.walls : []).find((/** @type {any} */ w) => Number(w?.level) === 0 && !w?.unterirdisch && Number(w?.thickness) > 0);
      const eInnen = hw ? (hw.refLine ? Number(hw.thickness) : Number(hw.thickness) / 2) : 0.36;
      const ebenen = model.storeys.map((/** @type {any} */ s) => Number(s.level)).filter(Number.isFinite), ganzOben = Math.max(...ebenen);
      const trLoecher = mitTreppenLoechern(model, customStairs, gs).loecher;
      for (const l of ebenen) if (l < ganzOben) ersetzteDecken.add(l);
      /** horizontal face at height y over the polygon `aussen` minus `loecher` (plan points {x, z}); `weg` = side the normal turns away from (−1 below, +1 above) */
      const flaeche = (/** @type {string} */ mk, /** @type {Array<{x: number, z: number}>} */ aussen, /** @type {Array<Array<{x: number, z: number}>>} */ loecher, /** @type {number} */ y, /** @type {number} */ weg) => {
        const v2 = (/** @type {{x: number, z: number}} */ p) => new THREE.Vector2(p.x, p.z);
        const kontur = aussen.map(v2), holes = loecher.map((h) => h.map(v2));
        const alle = [...kontur, ...holes.flat()];
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(kontur, holes)) {
          const A = V3(alle[a].x, y, alle[a].y), B = V3(alle[b].x, y, alle[b].y), C = V3(alle[c].x, y, alle[c].y);
          quad(mk, A, B, C, C, V3(A.x, y + weg, A.z));
        }
      };
      // storey slab of level l: above ground without id, a basement ceiling with id "ug<level>" (buildingModel; the base plate "-1"
      // is no storey slab) — Musterhaus 06.12.2026: the basement ceiling was left out, so the studio slab with its raw stair hole 5 cm off the
      // wall stayed in the picture (steps and white lines at the cut edges)
      const istGeschossDecke = (/** @type {any} */ sl, /** @type {number} */ l) => sl.level === l && !sl.kehlbalkenlage && (sl.id === undefined || sl.id === `ug${l}`);
      const huelle = (/** @type {number} */ l) => (deckenWeg ? null : (Array.isArray(model.slabs) ? model.slabs : [])
        .find((/** @type {any} */ sl) => istGeschossDecke(sl, l)));
      /** floor top yB and ceiling underside yD of storey l, m */
      const hoehenVon = (/** @type {number} */ l) => {
        const unter = huelle(l - 1), ueber = huelle(l);
        return {
          yB: Math.max(elevationOf(l, gs), unter ? deckenLage(unter, gs, "huelle").oberkante_m : -Infinity) + 0.004,
          yD: ueber ? deckenLage(ueber, gs, "huelle").unterkante_m - 0.004 : elevationOf(l + 1, gs) - 0.3,
        };
      };
      // No slab may cross a window: a stair opening that ends a few cm short of the inner wall face left a
      // strip of floor and ceiling across the landing window. Opening corners closer than LOCH_FANG_M to an edge of the inset ring are
      // moved onto it (2 mm inside, so the triangulation keeps a hole); the opening then runs to the wall as built. [ASSUMED] 0.12 m.
      const LOCH_FANG_M = 0.12;
      // No leftovers of the cut-out along the stairwell: the same catch for INNER walls — the stair stands 5 cm off the wall of
      // the stairwell, which left a 5 cm strip of floor and ceiling along it hanging in the well. Full-height drawn walls of the
      // stair's storey and the one above, as faces: a point = position along the wall `t` (m from a) and side `s` (m off the centre line).
      const wandFlaechen = (/** @type {number} */ l) => customWalls
        .filter((w) => (Number(w?.level) === l || Number(w?.level) === l + 1) && !(Number(w?.height) > 0) && w?.a && w?.b && Number(w?.thickness) > 0)
        .map((w) => {
          const ax = Number(w.a.x), az = Number(w.a.z), lang = Math.hypot(Number(w.b.x) - ax, Number(w.b.z) - az) || 1;
          const ex = (Number(w.b.x) - ax) / lang, ez = (Number(w.b.z) - az) / lang;
          return { ax, az, ex, ez, lang, halb: Number(w.thickness) / 2 };
        });
      /** opening corners near an edge of the inset ring moved onto it 2 mm inside (triangulation keeps a hole), near a face of an inner wall 1 cm into that wall (no floor crease) */
      const anRing = (/** @type {Array<{x: number, z: number}>} */ pts, /** @type {number} */ l) => pts.map((p0) => {
        const p = { ...p0 };
        for (let i = 0; i < n; i += 1) {
          const k = /** @type {any} */ (kanten[i]), d = k.aussen.x * (ring[i].x - p.x) + k.aussen.z * (ring[i].z - p.z); // inward distance, m
          if (d < LOCH_FANG_M) { p.x += k.aussen.x * (d - 0.002); p.z += k.aussen.z * (d - 0.002); }
        }
        for (const w of wandFlaechen(l)) {
          const t = (p.x - w.ax) * w.ex + (p.z - w.az) * w.ez, s = -(p.x - w.ax) * w.ez + (p.z - w.az) * w.ex;
          const d = Math.abs(s) - w.halb; // distance from the wall face, m
          if (t < -LOCH_FANG_M || t > w.lang + LOCH_FANG_M || d <= 0.002 || d >= LOCH_FANG_M) continue;
          const sg = Math.sign(s); // towards the wall = against the side the point lies on
          // Musterhaus 06.12.2026 night: 1 cm INTO the inner wall (before 2 mm in front of it) — the 2 mm of floor left along the wall drew
          // a dark crease line in the picture; an inner wall lies well inside the ring, so the hole still triangulates
          p.x -= -w.ez * sg * (d + 0.01); p.z -= w.ex * sg * (d + 0.01);
        }
        return p;
      });
      /** is the opening edge a→b one moved onto a wall (ring edge or inner wall face)? then the wall is its reveal */
      const anWand = (/** @type {{x: number, z: number}} */ a, /** @type {{x: number, z: number}} */ b, /** @type {number} */ l) =>
        kanten.some((/** @type {any} */ k, /** @type {number} */ j) => [a, b].every((p) => Math.abs(k.aussen.x * (ring[j].x - p.x) + k.aussen.z * (ring[j].z - p.z) - 0.002) < 1e-3))
        || wandFlaechen(l).some((w) => [a, b].every((p) => Math.abs(Math.abs(-(p.x - w.ax) * w.ez + (p.z - w.az) * w.ex) - w.halb + 0.01) < 1e-3));
      /** is the opening edge a→b one moved onto the inset ring (the hull wall lining)? */
      const anHuelle = (/** @type {{x: number, z: number}} */ a, /** @type {{x: number, z: number}} */ b) =>
        kanten.some((/** @type {any} */ k, /** @type {number} */ j) => [a, b].every((p) => Math.abs(k.aussen.x * (ring[j].x - p.x) + k.aussen.z * (ring[j].z - p.z) - 0.002) < 1e-3));
      const lochVon = (/** @type {number} */ l) => trLoecher.filter((h) => h.level === l).map((h) => anRing(h.points, l));
      // No hairline along a flight: the stairs stand 5 cm off the stairwell wall, the gap
      // showed as a line. The picture draws every stair body itself (the studio's are hidden, `ersetzt`), over the same prisms as the
      // studio (treppePlan.treppePrismen), its corners closer than LOCH_FANG_M to a wall face moved 1 cm INTO the wall (anRing; at
      // the hull behind its real inner face). Top and risers (`vorne`) tile, underside and sides plaster.
      // inner walls: anRing already puts the corner 1 cm into the wall; the hull: from the 0.36 ring (2 mm off) to 1 cm behind the
      // real inner face eInnen
      const amRing = (/** @type {{x: number, z: number}} */ p) => kanten.some((/** @type {any} */ k, /** @type {number} */ j) => Math.abs(k.aussen.x * (ring[j].x - p.x) + k.aussen.z * (ring[j].z - p.z) - 0.002) < 1e-3);
      const inWand = (/** @type {Array<{x: number, z: number}>} */ pts, /** @type {number} */ l) => anRing(pts, l).map((p, i) => {
        const p0 = pts[i], dx = p.x - p0.x, dz = p.z - p0.z, dd = Math.hypot(dx, dz);
        const mehr = amRing(p) ? eInnen - 0.36 + 0.012 : 0;
        return dd < 1e-9 || mehr === 0 ? p : { x: p.x + (dx / dd) * mehr, z: p.z + (dz / dd) * mehr };
      });
      for (const st of customStairs) {
        if (!st?.start) continue;
        const lvl = Math.round(Number(st.level) || 0), y0 = treppenBezug(model, lvl, gs).boden_m;
        for (const k of treppePrismen(st, treppeErgebnis(st, geschosshoehe(lvl, gs)))) {
          const kk = /** @type {any} */ (k), ringT = inWand(kk.ring, lvl), m = ringT.length;
          if (m < 3) continue;
          const un = Array.isArray(kk.unten_ring_m) && kk.unten_ring_m.length === m ? kk.unten_ring_m : kk.ring.map(() => kk.unten_m);
          const O = ringT.map((p) => V3(p.x, y0 + kk.oben_m, p.z)), Un = ringT.map((p, i) => V3(p.x, y0 + Number(un[i]), p.z));
          const tris = THREE.ShapeUtils.triangulateShape(ringT.map((p) => new THREE.Vector2(p.x, p.z)), []);
          for (const [a, b, c] of tris) { quad("fliese_rutsch", O[a], O[b], O[c], O[c], V3(O[a].x, O[a].y - 1, O[a].z)); quad("untersicht", Un[a], Un[b], Un[c], Un[c], V3(Un[a].x, Un[a].y + 1, Un[a].z)); }
          const mx = ringT.reduce((s_, p) => s_ + p.x, 0) / m, mz = ringT.reduce((s_, p) => s_ + p.z, 0) / m;
          const vorne = new Set(Array.isArray(kk.vorne) ? kk.vorne : []);
          for (let i = 0; i < m; i += 1) {
            const j = (i + 1) % m;
            quad(vorne.has(i) ? "fliese_rutsch" : "untersicht", Un[i], Un[j], O[j], O[i], V3(mx, (O[i].y + Un[i].y) / 2, mz));
          }
        }
      }
      treppenGebaut = customStairs.some((st) => st?.start);
      // Musterhaus 07.12.2026: the plaster strips over the slab zone (06.12. night) are gone again — not exactly coplanar with the studio
      // walls, they cut them along a diagonal that showed as a line on the stair wall.
      /** signed plan area (x-z), m² — > 0: counter-clockwise in (x, z) */
      const flaecheXZ = (/** @type {Array<{x: number, z: number}>} */ P) => P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p.x * q.z - q.x * p.z; }, 0) / 2;
      /** Sutherland–Hodgman: polygon `P` clipped to the convex polygon `C` shrunk by `ein` m (both plan points) */
      const clipKonvex = (/** @type {Array<{x: number, z: number}>} */ P, /** @type {Array<{x: number, z: number}>} */ C, /** @type {number} */ ein) => {
        const sg = Math.sign(flaecheXZ(C)) || 1;
        let out = P;
        for (let i = 0; i < C.length && out.length; i += 1) {
          const a = C[i], b = C[(i + 1) % C.length], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          // inward normal of edge a→b (left of it for a counter-clockwise ring)
          const nx = (-(b.z - a.z) / l) * sg, nz = ((b.x - a.x) / l) * sg;
          const f = (/** @type {{x: number, z: number}} */ p) => nx * (p.x - a.x) + nz * (p.z - a.z) - ein;
          /** @type {Array<{x: number, z: number}>} */
          const neu = [];
          out.forEach((p, j) => {
            const q = out[(j + 1) % out.length], fp = f(p), fq = f(q);
            if (fp >= 0) neu.push(p);
            if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); neu.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }); }
          });
          out = neu;
        }
        return out.length >= 3 && Math.abs(flaecheXZ(out)) > 1e-4 ? out : null;
      };
      /** polygon `P` clipped to one side of the line a→b: `seite` +1 keeps the left of a→b (x-z, counter-clockwise sense), −1 the right */
      const halbebene = (/** @type {Array<{x: number, z: number}>} */ P, /** @type {{x: number, z: number}} */ a, /** @type {{x: number, z: number}} */ b, /** @type {number} */ seite) => {
        const f = (/** @type {{x: number, z: number}} */ p) => seite * ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x));
        /** @type {Array<{x: number, z: number}>} */
        const neu = [];
        P.forEach((p, j) => {
          const q = P[(j + 1) % P.length], fp = f(p), fq = f(q);
          if (fp >= 0) neu.push(p);
          if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); neu.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }); }
        });
        return neu;
      };
      /**
       * Keeps a dark diagonal off the stairwell wall: a convex room minus a convex opening as convex
       * pieces WITHOUT holes. Before, the opening was a hole of the tiled floor, clipped to 3 mm inside the room; the L-shaped opening of the
       * U-stair covers almost the whole stairwell, and a hole that close to the outline made the triangulation (earcut) lay sliver
       * triangles across the well — seen from the hall they showed as a thin dark diagonal over the basement stairwell wall (found by
       * switching the exposé faces off per material and per room, 08.12.). Pieces: for every edge of the opening the part of the
       * remaining room outside it.
       * @returns {Array<Array<{x: number, z: number}>>} pieces with an area above 1 cm²
       */
      const ohneKonvex = (/** @type {Array<{x: number, z: number}>} */ P, /** @type {Array<{x: number, z: number}>} */ H) => {
        const innen = Math.sign(flaecheXZ(H)) || 1; // +1: H counter-clockwise, its inside lies left of each edge
        /** @type {Array<Array<{x: number, z: number}>>} */
        const teile = [];
        let rest = P;
        for (let i = 0; i < H.length && rest.length >= 3; i += 1) {
          const a = H[i], b = H[(i + 1) % H.length];
          const aussen = halbebene(rest, a, b, -innen);
          if (aussen.length >= 3 && Math.abs(flaecheXZ(aussen)) > 1e-4) teile.push(aussen);
          rest = halbebene(rest, a, b, innen);
        }
        return teile;
      };
      const istKonvex = (/** @type {Array<{x: number, z: number}>} */ P) => {
        let sg = 0;
        for (let i = 0; i < P.length; i += 1) {
          const a = P[i], b = P[(i + 1) % P.length], c = P[(i + 2) % P.length], k = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
          if (Math.abs(k) < 1e-9) continue;
          if (sg && Math.sign(k) !== sg) return false;
          sg = Math.sign(k);
        }
        return true;
      };
      for (const lvl of ebenen) {
        const { yB, yD } = hoehenVon(lvl);
        // stair openings (treppe.mitTreppenLoechern, the same outlines the studio cuts into its slabs): a stair of storey l opens the
        // ceiling of l and the floor of l + 1 — before, the floor ran over the stairwell and hid the basement stair (user 05.12.2026)
        flaeche(lvl < 0 ? "beton" : "eiche", ring, lochVon(lvl - 1), yB, -1);
        if (lvl < ganzOben) flaeche("untersicht", ring, lochVon(lvl), yD, 1);
        // Musterhaus 06.12.2026: the reveal of a stair opening is plastered white — a vertical face along every opening edge from the ceiling
        // of the storey below up to this floor, facing into the opening; an edge moved onto the wall (anRing) has the wall face instead
        if (ebenen.includes(lvl - 1)) {
          const yU = hoehenVon(lvl - 1).yD;
          for (const loch of lochVon(lvl - 1)) {
            const sg = Math.sign(flaecheXZ(loch)) || 1;
            loch.forEach((a, i) => {
              const b = loch[(i + 1) % loch.length], l = Math.hypot(b.x - a.x, b.z - a.z);
              if (l < 1e-3) return;
              // an edge moved onto a wall (anRing) gets the face too: between the ceiling below and this floor no wall runs through (slab
              // zone), without it a black gap stood there. To be flush without a shadow line, that face lies IN the wall
              // plane (the 2 mm of anRing taken back), reaches 1 cm over the wall above and below, and has the wall's own material (hull
              // lining "putz", drawn inner wall "innenwand") — 2 mm in front it drew a shadow line. A free edge is plastered like the walls.
              const ox = ((b.z - a.z) / l) * sg, oz = (-(b.x - a.x) / l) * sg; // outward normal of the opening edge (towards the wall)
              const huelleK = anHuelle(a, b), innenK = !huelleK && anWand(a, b, lvl - 1);
              // exactly in the wall plane: same material and normal as the wall, so the overlap cannot be told apart — any step, even
              // 0.5 mm, drew an edge line in the picture
              const zur = huelleK ? 0.002 - (eInnen - 0.36) : innenK ? -0.01 : 0, ue = huelleK || innenK ? 0.01 : 0, mk = huelleK ? "putz" : "innenwand";
              const A = { x: a.x + ox * zur, z: a.z + oz * zur }, B = { x: b.x + ox * zur, z: b.z + oz * zur };
              const weg = V3((A.x + B.x) / 2 + ox, (yU + yB) / 2, (A.z + B.z) / 2 + oz), y0 = yU - ue, y1 = yB + ue;
              // on the hull: the window and door openings of that edge stay open (a landing window reaches over the slab zone — the
              // reveal drew a strip of wall across it); f = fraction along A→B
              const j = huelleK ? kanten.findIndex((/** @type {any} */ k, /** @type {number} */ jj) => [a, b].every((p) => Math.abs(k.aussen.x * (ring[jj].x - p.x) + k.aussen.z * (ring[jj].z - p.z) - 0.002) < 1e-3)) : -1;
              const kj = j >= 0 ? /** @type {any} */ (kanten[j]) : null;
              const sOf = (/** @type {{x: number, z: number}} */ p) => (kj ? (p.x - kj.a.x) * kj.e.x + (p.z - kj.a.z) * kj.e.z : 0);
              const sa = sOf(A), sb = sOf(B), smin = Math.min(sa, sb), smax = Math.max(sa, sb);
              const luecken = kj ? envOpenings.filter((o) => Number(o?.edge) === j).map((o) => {
                const w = Number(o.width) || 1, u = Number(o.u) || 0, lv = Number(o.level) || 0;
                const unten = Number.isFinite(Number(o.y_unten_m)) ? Number(o.y_unten_m) : elevationOf(lv, gs) + (Number(o.sill) || 0);
                return { s0: u - w / 2, s1: u + w / 2, y0: unten, y1: unten + (Number(o.height) || 1) };
              }).filter((h) => h.s1 > smin && h.s0 < smax && h.y1 > y0 && h.y0 < y1) : [];
              const P = (/** @type {number} */ sv, /** @type {number} */ y) => { const f = smax - smin > 1e-9 ? (sv - sa) / (sb - sa) : 0; return V3(A.x + (B.x - A.x) * f, y, A.z + (B.z - A.z) * f); };
              const feld = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ ya, /** @type {number} */ yb) => {
                if (s1 - s0 > 1e-3 && yb - ya > 1e-3) quad(mk, P(s0, ya), P(s1, ya), P(s1, yb), P(s0, yb), weg);
              };
              if (!luecken.length) feld(smin, smax, y0, y1);
              else {
                const grenzen = [...new Set([smin, smax, ...luecken.flatMap((h) => [Math.max(smin, h.s0), Math.min(smax, h.s1)])])].sort((p, q) => p - q);
                for (let g = 0; g + 1 < grenzen.length; g += 1) {
                  const s0 = grenzen[g], s1 = grenzen[g + 1], mitte = (s0 + s1) / 2;
                  const zu = luecken.filter((h) => h.s0 < mitte && h.s1 > mitte).sort((p, q) => p.y0 - q.y0);
                  let y = y0;
                  for (const h of zu) { feld(s0, s1, y, Math.min(y1, h.y0)); y = Math.max(y, h.y1); }
                  feld(s0, s1, y, y1);
                }
              }
            });
          }
        }
        // Musterhaus 06.12.2026: rooms with their own floor (`boden`, e.g. "fliese") lie 3 mm above the storey floor, the stair openings of this
        // floor clipped to the room (convex rooms; a non-convex room with an opening keeps the default floor rather than cover the well)
        for (const z of customZones) {
          if (Number(z?.level) !== lvl || !z.boden || !mat[z.boden === "fliese" ? "fliese" : z.boden] || !Array.isArray(z.points) || z.points.length < 3) continue;
          const pts = z.points.map((/** @type {any} */ p) => ({ x: Number(p.x), z: Number(p.z) }));
          const konvex = istKonvex(pts);
          let geht = true;
          // Musterhaus 08.12.2026: the floor as convex pieces without holes — every opening reaching into the room is cut out (ohneKonvex); a
          // non-convex opening (the L of a U-stair with its landing) first as the triangles of its own outline, cut out one after another
          let teile = [pts];
          for (const h of lochVon(lvl - 1)) {
            if (!konvex) { if (clipKonvex(pts, h, 0) || clipKonvex(h, pts, 0)) geht = false; continue; }
            const teilKonvex = istKonvex(h) ? [h] : THREE.ShapeUtils.triangulateShape(h.map((p) => new THREE.Vector2(p.x, p.z)), []).map((d) => d.map((i) => h[i]));
            for (const H of teilKonvex) {
              if (!clipKonvex(pts, H, 0)) continue; // this part of the opening does not reach into the room
              teile = teile.flatMap((t) => ohneKonvex(t, H));
            }
          }
          const mk = z.boden === "fliese" ? "fliese" : z.boden;
          if (geht) for (const t of teile) flaeche(mk, t, [], yB + 0.003, -1);
        }
        // basement: the hull wall carries the dark plinth material on both faces; inside, a white plastered face on the inset ring
        // (Musterhaus 05.12.2026, laundry picture). Normals point into the room (away from the centre of the outer edge).
        // Window and door openings of this storey are left open in the lining (s along the edge from its start, m).
        if (lvl < 0 && lvl < ganzOben) {
          for (let i = 0; i < n; i += 1) {
            const a = ring[i], b = ring[(i + 1) % n], k = /** @type {any} */ (kanten[i]);
            const sA = (a.x - k.a.x) * k.e.x + (a.z - k.a.z) * k.e.z, sB = (b.x - k.a.x) * k.e.x + (b.z - k.a.z) * k.e.z;
            const at = (/** @type {number} */ sv, /** @type {number} */ y) => V3(k.a.x + k.e.x * sv - k.aussen.x * eInnen, y, k.a.z + k.e.z * sv - k.aussen.z * eInnen);
            const weg = V3((a.x + b.x) / 2 + k.aussen.x, (yB + yD) / 2, (a.z + b.z) / 2 + k.aussen.z);
            const feld = (/** @type {number} */ s0, /** @type {number} */ s1, /** @type {number} */ y0, /** @type {number} */ y1) => {
              if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) quad("putz", at(s0, y0), at(s1, y0), at(s1, y1), at(s0, y1), weg);
            };
            const loecher = envOpenings.filter((o) => Number(o?.level) === lvl && Number(o?.edge) === i)
              .map((o) => {
                const w = Number(o.width) || 1, u = Number(o.u) || 0, unten = Number.isFinite(Number(o.y_unten_m)) ? Number(o.y_unten_m) : elevationOf(lvl, gs) + (Number(o.sill) || 0);
                return { s0: u - w / 2, s1: u + w / 2, y0: unten, y1: unten + (Number(o.height) || 1) };
              }).sort((p, q) => p.s0 - q.s0);
            let s = sA;
            for (const h of loecher) {
              const h0 = Math.max(sA, h.s0), h1 = Math.min(sB, h.s1);
              if (h1 <= h0) continue;
              feld(s, h0, yB, yD); feld(h0, h1, yB, Math.max(yB, h.y0)); feld(h0, h1, Math.min(yD, h.y1), yD);
              s = h1;
            }
            feld(s, sB, yB, yD);
          }
        }
        // recessed ceiling spots on a 2.40 m grid in the storeys above ground that carry furniture [ASSUMED lighting of a picture]
        if (lvl < ganzOben && lvl >= 0 && moebel.some((m) => m.level === lvl)) {
          const xs = ring.map((/** @type {any} */ c) => c.x), zs = ring.map((/** @type {any} */ c) => c.z);
          for (let x = Math.min(...xs) + 1.2; x < Math.max(...xs) - 0.6; x += 2.4) for (let z = Math.min(...zs) + 1.2; z < Math.max(...zs) - 0.6; z += 2.4) {
            stab(V3(x, yD - 0.012, z), V3(x, yD, z), 0.06, "kachelrand", 28);
            stab(V3(x, yD - 0.014, z), V3(x, yD - 0.012, z), 0.042, "spot", 28);
          }
        }
      }
    }
  }
  // a drawn wall that ends below 1.30 m (counter back, parapet) is closed with a timber cap, 2 cm proud on every side
  for (const w of customWalls) {
    const h = Number(w?.height);
    if (!(h > 0.3 && h <= 1.3) || w.oberkante_bezug === "geschoss" || !w.a || !w.b) continue;
    const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const ex = dx / len, ez = dz / len, d = (Number(w.thickness) || 0.12) / 2 + 0.02, yW = elevationOf(Number(w.level) || 0, gs) + h;
    const E = (/** @type {number} */ l, /** @type {number} */ q, /** @type {number} */ y) => V3(w.a.x + ex * l - ez * q, y, w.a.z + ez * l + ex * q);
    hexa([E(-0.02, -d, yW), E(len + 0.02, -d, yW), E(len + 0.02, d, yW), E(-0.02, d, yW), E(-0.02, -d, yW + 0.04), E(len + 0.02, -d, yW + 0.04), E(len + 0.02, d, yW + 0.04), E(-0.02, d, yW + 0.04)], "arbeitsplatte");
  }
  for (const it of moebel) {
    const y0 = elevationOf(it.level, gs) + 0.004, raumhoehe_m = elevationOf(it.level + 1, gs) - 0.3 - elevationOf(it.level, gs);
    moebelKoerper(it.def, (mk, a0, a1, h0, h1, d0, d1, form) => {
      const P = (/** @type {number} */ a, /** @type {number} */ d, /** @type {number} */ h) => { const q = moebelPunkt(it, a, d); return V3(q.x, y0 + h, q.z); };
      if (form) {
        // a shape that fills the box: unit geometry scaled to the box extents (plan axes swapped for a quarter turn)
        const quer = Math.round(it.rot / 90) % 2 !== 0, ba = Math.abs(a1 - a0), bd = Math.abs(d1 - d0), bh = Math.abs(h1 - h0);
        if (ba < 1e-6 || bd < 1e-6 || bh < 1e-6) return;
        let g;
        if (form === "zylinder") g = new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
        else if (form === "schale") g = new THREE.CylinderGeometry(0.5, 0.3, 1, 28);
        else if (form === "kegel") g = new THREE.CylinderGeometry(0.12, 0.5, 1, 28);
        else {
          g = new THREE.SphereGeometry(0.5, 32, 20);
          if (form === "rund") {
            // superellipsoid: every coordinate of the unit sphere to the power 0.42 - a box with rounded edges and corners
            const pp = g.attributes.position;
            for (let k = 0; k < pp.count; k += 1) {
              const f = (/** @type {number} */ v) => Math.sign(v) * Math.pow(Math.abs(v) * 2, 0.42) * 0.5;
              pp.setXYZ(k, f(pp.getX(k)), f(pp.getY(k)), f(pp.getZ(k)));
            }
            g.computeVertexNormals();
          }
        }
        geos.push(g);
        const m = new THREE.Mesh(g, mat[mk]); m.castShadow = true; m.receiveShadow = true;
        m.scale.set(quer ? bd : ba, bh, quer ? ba : bd);
        m.position.copy(P((a0 + a1) / 2, (d0 + d1) / 2, (h0 + h1) / 2));
        gruppe.add(m);
        return;
      }
      hexa([P(a0, d0, h0), P(a1, d0, h0), P(a1, d1, h0), P(a0, d1, h0), P(a0, d0, h1), P(a1, d0, h1), P(a1, d1, h1), P(a0, d1, h1)], mk);
    }, { raumhoehe_m });
  }

  // pot plants and wall shelves inside (layer): the small things a furnished picture needs and no furniture type carries
  const I = L.innen || {};
  (Array.isArray(I.pflanzen) ? I.pflanzen : []).forEach((/** @type {any} */ pf, /** @type {number} */ i) => {
    const x = Number(pf.x), z = Number(pf.z), h = Number(pf.hoehe_m) || 1.5, y = elevationOf(Number(pf.level) || 0, gs) + 0.004 + (Number(pf.y_m) || 0);
    const topf = Math.min(0.2, h * 0.14), th = Math.min(0.36, h * 0.24), kr = h * 0.27;
    box("topf", x - topf, x + topf, y, y + th, z - topf, z + topf);
    if (h > 0.8) stab(V3(x, y + th, z), V3(x, y + h - kr, z), 0.018, "rinde", 8);
    krone(V3(x, y + h - kr, z), kr, kr * 1.05, kr, Math.round(260 * kr) + 40, Math.max(0.09, kr * 0.42), ["#3F6B2E", "#4F7E38", "#5E8E44"], zufall(900 + i));
  });
  for (const bd of Array.isArray(I.borde) ? I.borde : []) {
    const x0 = Math.min(bd.x0, bd.x1), x1 = Math.max(bd.x0, bd.x1), z0 = Math.min(bd.z0, bd.z1), z1 = Math.max(bd.z0, bd.z1), y = elevationOf(Number(bd.level) || 0, gs) + (Number(bd.hoehe_m) || 1.5);
    box("eiche", x0, x1, y, y + 0.035, z0, z1);
    // a few jars along the shelf, light and dark in turn
    const laengsX = x1 - x0 >= z1 - z0, len = laengsX ? x1 - x0 : z1 - z0, mq = laengsX ? (z0 + z1) / 2 : (x0 + x1) / 2;
    [0.08, 0.3, 0.72, 0.84].forEach((f, k) => {
      const l = (laengsX ? x0 : z0) + len * f, r = 0.045, hh = k % 2 ? 0.2 : 0.14;
      if (laengsX) box(k < 2 ? "keramik" : "topf", l - r, l + r, y + 0.035, y + 0.035 + hh, mq - r, mq + r); else box(k < 2 ? "keramik" : "topf", mq - r, mq + r, y + 0.035, y + 0.035 + hh, l - r, l + r);
    });
  }

  // ------------------------------------------------------------------ meshes
  for (const mk of Object.keys(reg)) {
    const r = reg[mk];
    if (!r.p.length || !mat[mk]) continue;
    const g = new THREE.BufferGeometry(); geos.push(g);
    g.setAttribute("position", new THREE.Float32BufferAttribute(r.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(r.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(r.u, 2));
    const m = new THREE.Mesh(g, mat[mk]);
    const flach = ["asphalt", "gehweg", "pflaster", "kies"].includes(mk);
    const glasig = mk === "glas" || mk === "klarglas" || mk === "satiniert";
    m.castShadow = !flach && !glasig; m.receiveShadow = true;
    if (glasig) m.userData.ohneAO = true;
    gruppe.add(m);
  }
  if (blaetter.length && mat.blatt) {
    const geo = new THREE.PlaneGeometry(1, 1); geos.push(geo);
    const im = new THREE.InstancedMesh(geo, mat.blatt, blaetter.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qr = new THREE.Quaternion(), s = new THREE.Vector3(), hoch = V3(0, 0, 1);
    blaetter.forEach((l, i) => { q.setFromUnitVectors(hoch, l.n); qr.setFromAxisAngle(hoch, l.rot); q.multiply(qr); s.set(l.s, l.s, l.s); m4.compose(l.p, q, s); im.setMatrixAt(i, m4); im.setColorAt(i, l.col); });
    im.castShadow = true; im.receiveShadow = true; im.userData.ohneAO = true;
    // the shadow of a leaf is the leaf, not its card
    im.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: /** @type {any} */ (mat.blatt).map, alphaTest: 0.45, side: THREE.DoubleSide });
    gruppe.add(im);
  }
  return {
    gruppe,
    gaubeMaterial: gaubeMat,
    // 115-06: the look of a studio dormer face (front / cheek) of ONE dormer, from the model; null = gaubeMaterial
    gaubeTeil: (/** @type {Record<string, any>} */ ud) => {
      if (ud?.kind !== "gaube" || (ud.teil !== "front" && !String(ud.teil).startsWith("wange"))) return null;
      const g = gauben.find((/** @type {any} */ x) => x?._idx === ud.id);
      return g ? gaubeStil(g, ud.teil === "front" ? "front" : "wangen") : null;
    },
    // Studio meshes the picture leaves out. What the group draws itself: the roof plane (now a body), the dormer roof faces and
    // panes, the placed hull windows and doors. And the hull slabs, but only where they reach the OUTER face of the facade
    // (huellDeckenBisAussen: envelope without slab-edge shell or insulation, 108-03) — their edge would stand in front of every
    // floor-length window as a light band; with an inset they end inside the wall and stay in the picture.
    // W-1118-07: over a gable roof this scene draws the rendered chimney itself — the studio's plain shaft box (kind "kamin") is hidden then
    // hull slabs: left out where they reach the facade (deckenWeg), and (Musterhaus 06.12.2026) every storey slab whose ceiling and floor
    // above the picture draws itself (all but the top storey's; base slab and collar-beam floor stay) — an inset slab is hidden in
    // the walls anyway except at stair openings, where its uncaught edge stood grey in the well and across the landing window (the
    // picture moves its openings onto the walls, the studio does not). Below the ceiling of a basement the picture's light ceiling
    // replaces the grey slab underside that showed there before.
    ersetzt: (ud) => (ud?.kind === "slab" && (deckenWeg || ((ud.slabId === undefined || ud.slabId === `ug${Number(ud.level)}`) && !ud.kehlbalkenlage && ersetzteDecken.has(Number(ud.level))))) || (dachGebaut && (ud?.kind === "globalroof" || (ud?.kind === "gaube" && String(ud?.teil).startsWith("dach"))))
      || (kaminGebaut && ud?.kind === "kamin")
      || (treppenGebaut && ud?.kind === "stair" && !!ud?.teil && ud?.teil !== "gelaender")
      || (ud?.kind === "gaube" && ud?.teil === "fenster") || (ud?.layer === "openings" && ud?.scope === "env" && (ud?.kind === "window" || ud?.kind === "door")),
    frei: () => { geos.forEach((g) => g.dispose()); gruppe.traverse((/** @type {any} */ o) => { o.customDepthMaterial?.dispose?.(); }); },
  };
}
