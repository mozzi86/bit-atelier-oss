// kostenBrille3d.js — puts the cost lens on the meshes of the BIM studio's 3D scene and takes it off again (user 23.12.2026).
//
// The lens is laid over what layers, the status lens and the graphic rules left: it only touches meshes that are visible, and a
// mesh a graphic rule painted keeps the rule's look (the user's own override wins [ASSUMED], its amount still counts as shown). An
// element with an amount gets its scale colour and, if numbers are on, the amount as a pattern on its surface; everything else
// fades to a neutral grey so the priced elements stand out. Nothing is stored in the model.
//
// Order in the studio (applyLayerVisibility): kostenZuruecknehmen() → status lens and rules (applyBrille3d) → construction state
// at a date (applyBauzustand3d, hides only) → kostenAnwenden(). What the date hides counts as not shown.
// The lens must come off first: applyBrille3d restores and replaces materials and would otherwise dispose the lens's copies.
//
// In:  the studio's scene handle `t` (buildingGroup, customGroup, optional hoverLoeschen) with t.kosten3d (see KostenSzene), set by
//      the studio's lens effect; absent = lens off. Out: kostenZuruecknehmen(), kostenAnwenden(), kostenAufraeumen(),
//      kostenSzeneZustand() (test hook). Changes materials and userData.kosten* of meshes only.

import * as THREE from "three";
import { netzSchluessel } from "./kostenBrille.js";
import { musterMasse, musterMaterial, musterTextur } from "./kostenMuster.js";

/**
 * @typedef {object} NetzBild how one mesh key looks under the lens
 * @property {string} farbe scale colour "#rrggbb"
 * @property {number} betrag amount of the element, euros (test hook, hover line)
 * @property {string} zahl digits written on the surface, e.g. "23.800" @property {string} einheit "€" or "€/m²"
 */
/**
 * @typedef {object} KostenSzene what the studio's lens effect hands over
 * @property {Map<string, NetzBild>} netze per mesh key (netzSchluessel)
 * @property {{farbe: string, deckkraft: number}} ohne look of a mesh without an amount (opacity 0…1)
 * @property {boolean} zahlen write the amount on the surface
 * @property {{id: string, dunkel: string, hell?: string, grund?: number, leuchten: number}} stil entry of KOSTEN_ZAHLEN.stile
 * @property {(gesehen: string[]) => void} [onGesehen] called after every pass with the mesh keys that were shown, sorted
 * @property {Map<string, THREE.Texture>} [texturen] cache of the tiles, owned by this module
 */

/** @param {any} t scene handle @returns {any[]} top-level elements the lens looks at */
const elemente = (t) => [t?.buildingGroup, t?.customGroup].flatMap((g) => g?.children ?? []);

/**
 * Takes the lens off every mesh: the material from before comes back, the lens's copy is disposed.
 * @param {any} t scene handle
 */
export function kostenZuruecknehmen(t) {
  if (!t?.kostenAn) return;
  // the hover tint lives on a private clone of the mesh's material and gives "its original" back later — that original would be
  // the lens's copy disposed below
  t.hoverLoeschen?.();
  for (const m of elemente(t)) {
    delete m.userData.kostenSchluessel; delete m.userData.kostenBetrag;
    m.traverse((/** @type {any} */ x) => {
      if (!x.isMesh || !x.userData.kostenOriginal) return;
      x.material.dispose?.();
      x.material = x.userData.kostenOriginal;
      delete x.userData.kostenOriginal;
    });
  }
  t.kostenAn = false;
}

/**
 * Puts the lens on the visible meshes. Without t.kosten3d nothing happens (lens off).
 * @param {any} t scene handle
 */
export function kostenAnwenden(t) {
  /** @type {KostenSzene|undefined} */
  const k = t?.kosten3d;
  if (!k) return;
  k.texturen = k.texturen || new Map();
  const texturen = k.texturen;
  /** @type {Set<string>} */
  const gesehen = new Set();
  for (const m of elemente(t)) {
    if (!m.visible || m.userData?.zeigeHilfe) continue;
    const schluessel = netzSchluessel(m.userData);
    const bild = schluessel ? k.netze.get(schluessel) : undefined;
    if (bild && schluessel) { gesehen.add(schluessel); m.userData.kostenSchluessel = schluessel; m.userData.kostenBetrag = bild.betrag; }
    if (m.userData?.brilleRegel !== undefined) continue; // painted by a graphic rule: the rule's look stays
    m.traverse((/** @type {any} */ x) => {
      if (!x.isMesh || x.userData?.zeigeHilfe || x.userData.kostenOriginal) return;
      if (Array.isArray(x.material) || typeof x.material?.clone !== "function") return;
      let neu;
      if (bild && k.zahlen) {
        const tk = `${bild.zahl}|${bild.einheit}|${bild.farbe}|${k.stil.id}`;
        let textur = texturen.get(tk);
        if (!textur) { textur = musterTextur({ zahl: bild.zahl, einheit: bild.einheit, farbe: bild.farbe, stil: k.stil }); texturen.set(tk, textur); }
        if (!x.geometry.boundingBox) x.geometry.computeBoundingBox();
        const kachel = musterMasse(x.geometry.boundingBox.getSize(new THREE.Vector3()));
        neu = musterMaterial(x.material, { textur, kachel, leuchten: k.stil.leuchten });
      } else {
        neu = x.material.clone();
        if (neu.color) neu.color.set(bild ? bild.farbe : k.ohne.farbe);
        if ("map" in neu) neu.map = null;
        if ("vertexColors" in neu) neu.vertexColors = false;
        if (bild) { neu.transparent = false; neu.opacity = 1; neu.depthWrite = true; }
        else { neu.transparent = true; neu.opacity = k.ohne.deckkraft; neu.depthWrite = false; }
      }
      x.userData.kostenOriginal = x.material;
      x.material = neu;
    });
  }
  t.kostenAn = true;
  k.onGesehen?.([...gesehen].sort());
}

/**
 * Lens off for good, or its look changed: the tiles of the cache are disposed. Call after kostenZuruecknehmen().
 * @param {KostenSzene|null|undefined} k the scene data whose cache is dropped
 */
export function kostenAufraeumen(k) {
  for (const tx of k?.texturen?.values() ?? []) tx.dispose();
  k?.texturen?.clear();
}

/**
 * What the lens shows right now, for tests: per top-level element its mesh key, amount, and whether a pattern is on it.
 * @param {any} t scene handle
 * @returns {{an: boolean, elemente: Array<{art: string|null, schluessel: string|null, betrag: number|null, muster: boolean, farbe: string|null, sichtbar: boolean}>}}
 */
export function kostenSzeneZustand(t) {
  return {
    an: Boolean(t?.kostenAn),
    elemente: elemente(t).map((m) => {
      let muster = false, farbe = /** @type {string|null} */ (null);
      m.traverse((/** @type {any} */ x) => {
        if (!x.isMesh || !x.userData.kostenOriginal || farbe !== null) return;
        muster = typeof x.material.customProgramCacheKey === "function" && x.material.customProgramCacheKey() === "kosten-muster";
        farbe = x.material.color ? `#${x.material.color.getHexString()}` : null;
      });
      return { art: m.userData?.kind ?? null, schluessel: m.userData?.kostenSchluessel ?? null, betrag: m.userData?.kostenBetrag ?? null, muster, farbe, sichtbar: m.visible };
    }),
  };
}
