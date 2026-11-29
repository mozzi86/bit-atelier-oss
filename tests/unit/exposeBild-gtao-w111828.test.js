// W-1118-28 follow-up: the one place that touches GTAOPass internals (exposeBild.aoOhneGlas) against the REAL GTAOPass of the
// installed three. Pins the revision the hook was checked against (GTAO_HAKEN_THREE): a three update fails here first, so the
// private pair `_overrideVisibility` / `_visibilityCache` is checked again instead of glass turning dark without a sound.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { aoOhneGlas, GTAO_HAKEN_THREE } from "@designer/lib/exposeBild.js";

/** Scene with a wall (in the occlusion), a glass pane (userData.ohneAO) and a line (GTAOPass hides it itself). */
function szeneMitGlas() {
  const szene = new THREE.Scene();
  const wand = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  const glas = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial());
  glas.userData.ohneAO = true;
  const linie = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  szene.add(wand, glas, linie);
  return { szene, wand, glas, linie };
}

describe("W-1118-28 aoOhneGlas against the installed GTAOPass", () => {
  it("three revision is the one the hook was checked against (update three → check aoOhneGlas, then raise GTAO_HAKEN_THREE)", () => {
    assert.equal(THREE.REVISION, GTAO_HAKEN_THREE);
  });
  it("the real pass is hooked: glass and lines hidden for the normal pass, everything shown again afterwards", () => {
    const { szene, wand, glas, linie } = szeneMitGlas();
    const gtao = /** @type {any} */ (new GTAOPass(szene, new THREE.PerspectiveCamera(), 8, 8));
    assert.equal(aoOhneGlas(gtao, szene), true);
    gtao._overrideVisibility();
    assert.deepEqual([wand.visible, glas.visible, linie.visible], [true, false, false]);
    gtao._restoreVisibility();
    assert.deepEqual([wand.visible, glas.visible, linie.visible], [true, true, true]);
    gtao.dispose();
  });
  it("a pass without the private pair is left alone and reported (false, warning), nothing thrown", (t) => {
    const warn = t.mock.method(console, "warn", () => {});
    const { szene } = szeneMitGlas();
    assert.equal(aoOhneGlas({ render() {} }, szene), false);
    assert.equal(warn.mock.callCount(), 1);
  });
});
