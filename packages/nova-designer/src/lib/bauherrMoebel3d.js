// bauherrMoebel3d.js — the client moves furniture in 3D (W-1118-22 stage 2, work plan 3.3).
//
// One truth (110-05): the building is the GLB the BIM studio wrote from ITS scene, shown by the portal viewer
// (bauherrBetrachter.js) — no second renderer, no own walls. This module only adds what the client edits: the furniture of the
// released projection as the SAME bodies the studio draws for its layer "Möblierung" (exposeMoebel.moebelKoerper →
// moebelSzene.moebelGruppe, plain white-model look), standing on the storey elevation `hoehe` of the projection. The studio
// lifts furniture onto its room slabs (moebelSzene.BODEN_OBERKANTE_M), but the client's GLB carries no room slabs
// (bauherrModell3d.js BAUHERR_EBENEN), so here a piece stands on the storey floor itself [ASSUMED: storey elevation = top of
// the floor slab in the GLB].
//
// So the rooms can be seen from above, the building is cut horizontally above the active storey (clipping planes on the
// GLB's materials only; the furniture is never cut).
//
// Picking happens in PLAN coordinates, not on meshes: the pointer ray meets the floor plane of the active storey, and the piece
// whose box (bauherrMoeblierung.moebelBox) contains that point is hit. Moving uses the same plane — the caller applies the same
// rules as in the plan (grid, walls, neighbours, never out of the room). A press on a piece stops the orbit controls for that
// drag; a press on empty floor rotates the view as before, and a short tap there clears the selection.
//
// Units: METRES, model frame of the studio (x, y = up, z = the plan's second axis = projection `y`).
// In:  host element, GLB buffer, callbacks. Out: a handle with zeigen()/einpassen()/beenden().
// Side effects: one WebGL context (through the viewer), pointer listeners on the host element.

import * as THREE from "three";
import { betrachterStarten } from "@designer/lib/bauherrBetrachter";
import { moebelKoerper, moebelPunkt } from "@designer/lib/exposeMoebel";
import { moebelGruppe, moebelGruppeFreigeben } from "@designer/lib/moebelSzene";
import { moebelBox } from "@core/lib/bauherrMoeblierung";

/** Height of the horizontal cut above the storey elevation, m [ASSUMED: above a 2.0 m wardrobe, below a usual ceiling]. */
export const SCHNITT_UEBER_GESCHOSS_M = 2.2;
/** Movement (CSS pixels) below which a press on empty floor counts as a tap, not as rotating the view. */
const TIPP_PX = 6;
/** Colours of the markers on the floor (plain hex, no UI theme in WebGL): selection blue, collision red, free area green. */
const FARBE = Object.freeze({ wahl: 0x2563eb, kollision: 0xdc2626, flaeche: 0x16a34a });

/**
 * The bodies of projection furniture as boxes in model coordinates (moebelSzene.MoebelQuader).
 * @param {ReadonlyArray<{id: string, typ: string, name: string, kategorie: string, b: number, t: number, x: number, y: number, rot: number}>} moebel
 * @param {number} boden_m floor the pieces stand on, model metres (the storey elevation)
 * @returns {import("@designer/lib/moebelSzene").MoebelQuader[]}
 */
export function quaderAusProjektion(moebel, boden_m) {
  /** @type {import("@designer/lib/moebelSzene").MoebelQuader[]} */
  const aus = [];
  for (const m of moebel || []) {
    // the projection carries type id, name, size and category — enough for the body picker (moebelArt), no catalogue needed
    const def = { id: m.typ, name: m.name, b: m.b, t: m.t, kategorie: m.kategorie };
    const it = { x: m.x, z: m.y, rot: m.rot };
    moebelKoerper(def, (mk, a0, a1, h0, h1, d0, d1, form) => {
      const p = moebelPunkt(it, a0, d0), q = moebelPunkt(it, a1, d1);
      const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x), z0 = Math.min(p.z, q.z), z1 = Math.max(p.z, q.z);
      if (x1 - x0 < 1e-6 || z1 - z0 < 1e-6 || Math.abs(h1 - h0) < 1e-6) return;
      aus.push({ item: m.id, typ: m.typ, level: 0, mk, form: form || null, x0, x1, z0, z1, y0: boden_m + Math.min(h0, h1), y1: boden_m + Math.max(h0, h1) });
    });
  }
  return aus;
}

/**
 * Starts the 3D furniture view.
 * @param {HTMLElement} el host element (sized by the caller)
 * @param {ArrayBuffer} puffer GLB of the studio scene
 * @param {{ onRunter: (key: string|null, p: {x: number, y: number}|null) => void, onZiehen: (p: {x: number, y: number}) => void,
 *   onHoch: () => void }} rueckruf plan points in metres (x, y = model z); key = "<room>\u0000<id>" of the hit piece or null for a tap
 *   on empty floor
 * @returns {Promise<{ zeigen: (z: Zustand) => void, einpassen: (r: {x0: number, y0: number, x1: number, y1: number}, hoehe: number) => void,
 *   beenden: () => void }>}
 */
export async function moebel3dStarten(el, puffer, rueckruf) {
  const b = await betrachterStarten(el, puffer);
  const { szene, kamera, steuerung, renderer, modell, zeichnen } = b;

  // horizontal cut of the BUILDING only: clipping planes on the GLB's materials
  const schnitt = new THREE.Plane(new THREE.Vector3(0, -1, 0), SCHNITT_UEBER_GESCHOSS_M);
  renderer.localClippingEnabled = true;
  modell.traverse((/** @type {any} */ o) => {
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) { m.clippingPlanes = [schnitt]; m.needsUpdate = true; }
  });

  /** @type {THREE.Group|null} */
  let moebelG = null;
  const marken = new THREE.Group();
  marken.name = "bauherr-marken";
  szene.add(marken);
  const markenLeeren = () => {
    for (const c of [...marken.children]) {
      marken.remove(c);
      /** @type {any} */ (c).geometry?.dispose?.();
      /** @type {any} */ (c).material?.dispose?.();
    }
  };
  b.aufraeumen(() => { markenLeeren(); moebelGruppeFreigeben(moebelG); szene.remove(marken); });

  /** @type {Zustand} */
  let zustand = { moebel: [], hoehe: 0, gewaehlt: null, kollidiert: new Set(), flaechen: [] };
  const boden = () => zustand.hoehe;

  /**
   * A flat polygon slightly above the floor (plan points in m).
   * @param {ReadonlyArray<{x: number, y: number}>} punkte @param {number} farbe @param {number} deckkraft @param {number} heben_m
   */
  const flach = (punkte, farbe, deckkraft, heben_m) => {
    if (!punkte || punkte.length < 3) return;
    const form = new THREE.Shape(punkte.map((p) => new THREE.Vector2(p.x, -p.y)));
    const geo = new THREE.ShapeGeometry(form);
    geo.rotateX(-Math.PI / 2); // shape plane (x, −z) → floor plane (x, z)
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity: deckkraft, depthWrite: false, side: THREE.DoubleSide }));
    mesh.position.y = boden() + heben_m;
    mesh.renderOrder = 2;
    marken.add(mesh);
  };

  /** @param {Zustand} z */
  const zeigen = (z) => {
    zustand = z;
    schnitt.constant = z.hoehe + SCHNITT_UEBER_GESCHOSS_M;
    moebelGruppeFreigeben(moebelG);
    moebelG = moebelGruppe(quaderAusProjektion(z.moebel, boden()));
    szene.add(moebelG);
    markenLeeren();
    for (const f of z.flaechen || []) flach(f.punkte, f.kollision ? FARBE.kollision : FARBE.flaeche, 0.28, 0.005);
    for (const m of z.moebel) {
      const key = `${m.raum}\u0000${m.id}`;
      const an = key === z.gewaehlt, rot = z.kollidiert.has(key);
      if (!an && !rot) continue;
      const k = moebelBox(m), r = 0.04;
      flach([{ x: k.x0 - r, y: k.y0 - r }, { x: k.x1 + r, y: k.y0 - r }, { x: k.x1 + r, y: k.y1 + r }, { x: k.x0 - r, y: k.y1 + r }],
        rot ? FARBE.kollision : FARBE.wahl, 0.55, 0.01);
    }
    zeichnen();
  };

  /** Camera over one storey: looks at the middle of its rooms from the south-east, about 55° from above. */
  const einpassen = (/** @type {{x0: number, y0: number, x1: number, y1: number}} */ r, /** @type {number} */ hoehe) => {
    const mitte = new THREE.Vector3((r.x0 + r.x1) / 2, hoehe, (r.y0 + r.y1) / 2);
    const radius = Math.max(2, Math.hypot(r.x1 - r.x0, r.y1 - r.y0) / 2);
    const abstand = (radius / Math.sin((kamera.fov * Math.PI) / 360)) * 1.1;
    kamera.position.set(mitte.x + abstand * 0.4, mitte.y + abstand * 0.8, mitte.z + abstand * 0.45);
    kamera.near = Math.max(0.05, abstand / 200);
    kamera.updateProjectionMatrix();
    steuerung.target.copy(mitte);
    steuerung.update();
    zeichnen();
  };

  // ---- pointer: plan point on the floor plane of the active storey -------------------------------------------------------
  const strahl = new THREE.Raycaster();
  const ebene = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** @param {PointerEvent} e @returns {{x: number, y: number}|null} */
  const planPunkt = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    strahl.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), kamera);
    ebene.constant = -boden();
    const p = strahl.ray.intersectPlane(ebene, new THREE.Vector3());
    return p ? { x: p.x, y: p.z } : null;
  };
  /** @type {{ id: number, zieht: boolean, x: number, y: number }|null} */
  let druck = null;
  const runter = (/** @type {PointerEvent} */ e) => {
    const p = planPunkt(e);
    const treffer = p ? [...zustand.moebel].reverse().find((m) => { const k = moebelBox(m); return p.x >= k.x0 && p.x <= k.x1 && p.y >= k.y0 && p.y <= k.y1; }) : null;
    if (treffer && p) {
      // a piece is held: the view must not turn under the finger
      e.stopPropagation();
      e.preventDefault();
      steuerung.enabled = false;
      el.setPointerCapture?.(e.pointerId);
      druck = { id: e.pointerId, zieht: true, x: e.clientX, y: e.clientY };
      rueckruf.onRunter(`${treffer.raum}\u0000${treffer.id}`, p);
    } else {
      druck = { id: e.pointerId, zieht: false, x: e.clientX, y: e.clientY };
    }
  };
  const bewegt = (/** @type {PointerEvent} */ e) => {
    if (!druck?.zieht || e.pointerId !== druck.id) return;
    const p = planPunkt(e);
    if (p) rueckruf.onZiehen(p);
  };
  const hoch = (/** @type {PointerEvent} */ e) => {
    if (!druck || e.pointerId !== druck.id) return;
    const d = druck;
    druck = null;
    steuerung.enabled = true;
    if (d.zieht) rueckruf.onHoch();
    else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < TIPP_PX) rueckruf.onRunter(null, null);
  };
  // capture phase on the host: runs before the controls' own listener on the canvas
  el.addEventListener("pointerdown", runter, true);
  el.addEventListener("pointermove", bewegt, true);
  el.addEventListener("pointerup", hoch, true);
  el.addEventListener("pointercancel", hoch, true);
  b.aufraeumen(() => {
    el.removeEventListener("pointerdown", runter, true);
    el.removeEventListener("pointermove", bewegt, true);
    el.removeEventListener("pointerup", hoch, true);
    el.removeEventListener("pointercancel", hoch, true);
  });

  return { zeigen, einpassen, beenden: b.beenden };
}

/**
 * What the 3D view shows.
 * @typedef {{ moebel: ReadonlyArray<{id: string, raum: string, typ: string, name: string, kategorie: string, b: number, t: number,
 *   x: number, y: number, rot: number}>, hoehe: number, gewaehlt: string|null, kollidiert: Set<string>,
 *   flaechen: ReadonlyArray<{punkte: ReadonlyArray<{x: number, y: number}>, kollision: boolean}> }} Zustand
 *   moebel: the pieces of the active storey; hoehe: its storey elevation (m); gewaehlt / kollidiert: keys "<room>\u0000<id>";
 *   flaechen: movement areas while dragging (plan metres), red when they collide
 */
