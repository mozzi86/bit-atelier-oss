// xrDurchsicht.js — how the AR session looks and behaves on light see-through glasses (phase 127).
//
// On an additive display black adds no light: filled, dark surfaces and dark lines vanish, a white panel glares. So the model is drawn
// as bright edges only (the faces still write depth, so edges behind a wall stay hidden, and picking is untouched), the outlines of the
// pointing states get bright colours (their dash form stays the second cue) and the panel turns black with light text.
// The narrow field of view (about 50°) is why the panel follows the person lazily instead of staying at one place.
// All changes are undone when the session ends. Not accepted on a device.
//
// In:  a three scene, the session's environmentBlendMode, the head pose. Out: colours, a reversible restyling, a panel place.

import * as THREE from "three";
import { ZEIGE_ZUSTAENDE } from "@core/lib/zeigen/zustaende.js";

/** Bright colours for additive displays [ASSUMED: to be checked on a device]. State outlines keep their dash form. */
export const DURCHSICHT_FARBEN = Object.freeze({
  kante: "#e2e8f0",
  fokus: "#5eead4",
  auswahl: "#93c5fd",
  warnung: "#fbbf24",
  fehler: "#ff8a8a",
});

/** Panel colours on an additive display (black = see-through). Same keys as TAFEL_FARBEN. */
export const DURCHSICHT_TAFEL = Object.freeze({
  flaeche: "#000000",
  text: "#ffffff",
  leise: "#cbd5e1",
  primaer: "#ffffff",
  primaerText: "#000000",
  fehler: DURCHSICHT_FARBEN.fehler,
  warnung: DURCHSICHT_FARBEN.warnung,
  fokus: DURCHSICHT_FARBEN.fokus,
});

/** Edges between faces closer than this angle (degrees) are not drawn (as the outlines of hervorheben.js). */
const KANTEN_WINKEL_GRAD = 30;

/** @param {any} session  XRSession. @returns {boolean} true on a see-through display that adds light (black is invisible). */
export function istDurchsicht(session) {
  return session?.environmentBlendMode === "additive";
}

/**
 * Restyles a scene for an additive display. Call nachziehen() every frame: highlights and previews appear during the session.
 * @param {THREE.Object3D} szene
 * @param {{ohne?: THREE.Object3D[]}} [opt]  Subtrees left alone (the XR rig with panel and lasers).
 * @returns {{nachziehen: () => void, zurueck: () => void}}
 */
export function durchsichtStil(szene, opt = {}) {
  const ohne = new Set(opt.ohne ?? []);
  /** @type {Map<any, boolean>} material -> colorWrite before */
  const flaechen = new Map();
  /** @type {Map<any, number>} line material -> colour before */
  const linien = new Map();
  /** @type {Map<any, THREE.LineSegments>} mesh -> added edges */
  const kanten = new Map();
  /** @type {Set<THREE.Object3D>} */
  const versteckt = new Set();
  const kantenFarbe = new THREE.Color(DURCHSICHT_FARBEN.kante).getHex();

  const linieFaerben = (/** @type {any} */ o) => {
    const m = o.material;
    if (!m?.color || linien.has(m)) return;
    linien.set(m, m.color.getHex());
    const z = /** @type {keyof typeof DURCHSICHT_FARBEN} */ (o.userData.zeigeZustand);
    m.color.set(Object.hasOwn(ZEIGE_ZUSTAENDE, z) ? DURCHSICHT_FARBEN[z] : DURCHSICHT_FARBEN.kante);
  };

  const gehe = (/** @type {any} */ o) => {
    if (ohne.has(o)) return;
    if (o.type === "GridHelper") { if (o.visible) { o.visible = false; versteckt.add(o); } return; }
    if (o.isLine) linieFaerben(o);
    else if (o.isMesh && !o.userData.zeigeHilfe) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m && m.colorWrite) { flaechen.set(m, true); m.colorWrite = false; }
      }
      if (!kanten.has(o) && o.geometry?.attributes?.position) {
        const material = new THREE.LineBasicMaterial({ color: kantenFarbe });
        const erst = Array.isArray(o.material) ? o.material[0] : o.material;
        material.clippingPlanes = erst?.clippingPlanes ?? null;
        const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, KANTEN_WINKEL_GRAD), material);
        l.name = "xr-durchsicht-kanten";
        l.raycast = () => {};
        l.userData.zeigeHilfe = true;
        kanten.set(o, l);
        linien.set(material, kantenFarbe); // its own line: nothing to recolour
        o.add(l);
      }
    }
    for (const k of o.children) gehe(k);
  };

  return {
    nachziehen: () => gehe(szene),
    zurueck: () => {
      for (const [m, v] of flaechen) m.colorWrite = v;
      for (const [o, l] of kanten) { o.remove(l); l.geometry.dispose(); linien.delete(l.material); /** @type {any} */ (l.material).dispose(); }
      for (const [m, farbe] of linien) m.color.setHex(farbe);
      for (const o of versteckt) o.visible = true;
      flaechen.clear(); linien.clear(); kanten.clear(); versteckt.clear();
    },
  };
}

/** Panel in AR: distance from the eyes and drop below them, m; scale of the panel [ASSUMED: ~32° wide, below the line of sight]. */
export const TAFEL_AR = Object.freeze({ abstand_m: 0.9, tiefer_m: 0.3, massstab: 0.8 });
/** The panel stays put until the head has turned or moved this far [ASSUMED: half of a ~50° field of view]. */
export const NACHFUEHR_WINKEL_RAD = (30 * Math.PI) / 180;
export const NACHFUEHR_WEG_M = 0.6;

/**
 * Where the panel goes in AR: in front of the head, only when it has drifted out of view (lazy follow - it must hold still while aimed at).
 * @param {{x: number, y: number, z: number, gier: number}} kopf  Head in user space, m; gier = yaw, rad (0 = -Z, positive to the left).
 * @param {{x: number, y: number, z: number, gier: number, kopfX: number, kopfZ: number}|null} ort  Current place; null = not placed yet.
 * @returns {{x: number, y: number, z: number, gier: number, kopfX: number, kopfZ: number}|null} the new place, null = leave it.
 */
export function tafelNachfuehren(kopf, ort) {
  if (ort) {
    const dreh = Math.abs(Math.atan2(Math.sin(kopf.gier - ort.gier), Math.cos(kopf.gier - ort.gier)));
    if (dreh <= NACHFUEHR_WINKEL_RAD && Math.hypot(kopf.x - ort.kopfX, kopf.z - ort.kopfZ) <= NACHFUEHR_WEG_M) return null;
  }
  return {
    x: kopf.x - Math.sin(kopf.gier) * TAFEL_AR.abstand_m,
    y: kopf.y - TAFEL_AR.tiefer_m,
    z: kopf.z - Math.cos(kopf.gier) * TAFEL_AR.abstand_m,
    gier: kopf.gier, kopfX: kopf.x, kopfZ: kopf.z,
  };
}
