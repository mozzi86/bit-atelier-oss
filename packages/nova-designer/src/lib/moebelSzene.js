// moebelSzene.js — the placed furniture as white-model bodies in the 3D scene of the BIM studio (plan 115-11, D-115-46).
//
// User finding 15.11.2026: furniture placed in the interior plan did not show in 3D — when walking through, the rooms were
// empty. The bodies already exist for the exposé picture (exposeMoebel.js: type → boxes with usual heights); this module
// puts the same bodies into the working scene, in the plain look of the studio (light grey, sanitary objects white-blue,
// glass clear). ONE body definition for picture and studio, no second one (the unfinished branch had its own moebelKoerper.js,
// which also lost the room GUID — review R-W111802-3; it was not taken over).
//
// Rooms: moebelAufloesen (exposeMoebel.js) resolves the furnishing keys (`guid:` first, `id:`, legacy) and puts every piece
// on the storey of the room that contains it. Heights: the piece stands on the room floor of the studio, i.e. the storey
// elevation (hoehen.js elevationOf) plus the floor slab the studio draws for a room (BODEN_OBERKANTE_M).
//
// Units: METRES, model frame of the studio (x, y = up, z = the zones' second plan axis).
// In:  complexData.moeblierung, customZones, custom types, storey table. Out: box list (pure) / THREE.Group (moebelGruppe).

import * as THREE from "three";
import { moebelAufloesen, moebelKoerper, moebelPunkt } from "@designer/lib/exposeMoebel";
import { alleKatalogTypen, raumGuid } from "@designer/lib/moebel";
import { elevationOf } from "@core/lib/bauteil/hoehen.js";

/**
 * Top of the room floor above the storey elevation, m: the studio draws a room as a 0,08 m slab lifted by 0,04 m
 * (BitBimStudio, "Räume/Zonen als Bodenfläche"), so furniture stands on 0,12 m. Not a floor build-up of the design.
 */
export const BODEN_OBERKANTE_M = 0.12;

/**
 * One furniture box in model coordinates, metres.
 * @typedef {{item: string, typ: string, level: number, mk: string, form: string|null,
 *   x0: number, x1: number, y0: number, y1: number, z0: number, z1: number}} MoebelQuader
 */

/**
 * The bodies of all placed furniture as axis-parallel boxes in model coordinates (pieces turn in 90° steps only).
 * @param {object} e
 * @param {Record<string, any[]>|null|undefined} e.moeblierung complexData.moeblierung (room key → items)
 * @param {any[]} e.zonen customZones of the model [{points, level, _idx, guid?, name}]
 * @param {any[]|null} [e.eigene] custom types of the project (complexData.moebel_eigene)
 * @param {any} [e.geschosse] storey table (hoehen.js Geschosse) — storey elevations and the clear height of a room
 * @returns {MoebelQuader[]}
 */
export function moebelQuader({ moeblierung, zonen, eigene = null, geschosse }) {
  const raeume = (zonen || []).map((z) => ({ ...z, guid: raumGuid(z) }));
  const moebel = moebelAufloesen(moeblierung || null, raeume, alleKatalogTypen(eigene || []));
  /** @type {MoebelQuader[]} */
  const aus = [];
  for (const it of moebel) {
    const ebene = elevationOf(it.level, geschosse);
    const y0 = ebene + BODEN_OBERKANTE_M;
    // clear height for bodies that reach the ceiling (tiled-stove shaft, pendant lamps): storey height minus 0,30 m slab
    // [ASSUMED as exposeSzene.js]
    const raumhoehe_m = elevationOf(it.level + 1, geschosse) - ebene - 0.3 - BODEN_OBERKANTE_M;
    moebelKoerper(it.def, (mk, a0, a1, h0, h1, d0, d1, form) => {
      const p = moebelPunkt(it, a0, d0), q = moebelPunkt(it, a1, d1);
      const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), z0 = Math.min(p.z, q.z), z1 = Math.max(p.z, q.z);
      if (x1 - x0 < 1e-6 || z1 - z0 < 1e-6 || Math.abs(h1 - h0) < 1e-6) return;
      aus.push({ item: it.id, typ: it.typ, level: it.level, mk, form: form || null, x0, x1, z0, z1, y0: y0 + Math.min(h0, h1), y1: y0 + Math.max(h0, h1) });
    }, { raumhoehe_m: Math.max(2, raumhoehe_m) });
  }
  return aus;
}

/** Material keys of exposeBild that read as sanitary ceramics / metal, and as glass, in the plain studio look. */
const SANITAER_MK = new Set(["keramik", "edelstahl"]);
const GLAS_MK = new Set(["klarglas", "feuerglas", "bildschirm"]);

/**
 * The furniture boxes as a THREE.Group for the studio scene. Every mesh carries userData.layer "moebel" (the layer
 * "Möblierung" of the studio switches it) and is not pickable: furniture is edited in the interior plan, a click in 3D
 * must keep selecting the wall or room behind it. Dispose with moebelGruppeFreigeben().
 * @param {MoebelQuader[]} quader result of moebelQuader()
 * @returns {THREE.Group}
 */
export function moebelGruppe(quader) {
  const gruppe = new THREE.Group();
  gruppe.name = "moebel";
  gruppe.userData.layer = "moebel";
  // three shared materials (white model): furniture light grey, sanitary white-blue, glass clear
  const mat = {
    moebel: new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.85 }),
    sanitaer: new THREE.MeshStandardMaterial({ color: 0xf0f9ff, roughness: 0.4 }),
    glas: new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.1, transparent: true, opacity: 0.35 }),
  };
  gruppe.userData.materialien = Object.values(mat);
  for (const q of quader) {
    const b = q.x1 - q.x0, h = q.y1 - q.y0, t = q.z1 - q.z0;
    let geo;
    if (q.form === "zylinder") geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
    else if (q.form === "schale") geo = new THREE.CylinderGeometry(0.5, 0.3, 1, 16);
    else if (q.form === "kegel") geo = new THREE.CylinderGeometry(0.12, 0.5, 1, 16);
    else if (q.form === "kugel") geo = new THREE.SphereGeometry(0.5, 16, 10);
    else geo = new THREE.BoxGeometry(1, 1, 1); // "rund" (cushion) stays a box in the plain look
    const m = new THREE.Mesh(geo, GLAS_MK.has(q.mk) ? mat.glas : SANITAER_MK.has(q.mk) ? mat.sanitaer : mat.moebel);
    m.scale.set(b, h, t);
    m.position.set((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2);
    m.castShadow = true; m.receiveShadow = true;
    m.raycast = () => {};
    m.userData.layer = "moebel"; m.userData.kind = "moebel"; m.userData.item = q.item; m.userData.level = q.level;
    m.updateMatrix(); m.matrixAutoUpdate = false;
    gruppe.add(m);
  }
  return gruppe;
}

/**
 * Frees the geometries and the shared materials of a group made by moebelGruppe().
 * @param {THREE.Group|null|undefined} gruppe
 */
export function moebelGruppeFreigeben(gruppe) {
  if (!gruppe) return;
  gruppe.children.forEach((c) => /** @type {any} */ (c).geometry?.dispose?.());
  (gruppe.userData.materialien || []).forEach((/** @type {any} */ m) => m.dispose?.());
  gruppe.parent?.remove(gruppe);
}
