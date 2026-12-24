// 127-01/-02: see-through restyling (additive glasses), the lazily following panel and operating with hands.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { umrissLinie } from "@core/lib/zeigen/hervorheben.js";
import { DURCHSICHT_FARBEN, DURCHSICHT_TAFEL, TAFEL_AR, durchsichtStil, istDurchsicht, tafelNachfuehren } from "@core/lib/zeigen/xrDurchsicht.js";
import { TAFEL_FARBEN, tafelInhalt, tafelLayout, tafelZeichnen } from "@core/lib/zeigen/xrTafel.js";

const hell = (/** @type {string} */ hex) => { const c = parseInt(hex.slice(1), 16); return 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255); };

describe("see-through glasses", () => {
  it("only an additive display is one", () => {
    assert.equal(istDurchsicht({ environmentBlendMode: "additive" }), true);
    assert.equal(istDurchsicht({ environmentBlendMode: "alpha-blend" }), false);
    assert.equal(istDurchsicht(null), false);
  });
  it("draws the model as bright edges and gives everything back afterwards", () => {
    const szene = new THREE.Scene(), rig = new THREE.Group();
    const wand = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 0.2), new THREE.MeshStandardMaterial({ color: 0x333333 }));
    const umriss = umrissLinie(new THREE.EdgesGeometry(wand.geometry), "fehler");
    const raster = new THREE.GridHelper(10, 10), tafel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial());
    wand.add(umriss); rig.add(tafel); szene.add(wand, raster, rig);
    const vorher = /** @type {any} */ (umriss.material).color.getHexString();
    const stil = durchsichtStil(szene, { ohne: [rig] });
    stil.nachziehen(); stil.nachziehen(); // twice: nothing is added twice
    assert.equal(wand.material.colorWrite, false);
    assert.equal(wand.children.filter((o) => o.name === "xr-durchsicht-kanten").length, 1);
    assert.equal(`#${/** @type {any} */ (umriss.material).color.getHexString()}`, DURCHSICHT_FARBEN.fehler);
    assert.equal(raster.visible, false);
    assert.equal(tafel.material.colorWrite, true); // the rig is left alone
    stil.zurueck();
    assert.equal(wand.material.colorWrite, true);
    assert.equal(wand.children.length, 1);
    assert.equal(/** @type {any} */ (umriss.material).color.getHexString(), vorher);
    assert.equal(raster.visible, true);
  });
  it("uses bright colours and a black panel", () => {
    for (const f of Object.values(DURCHSICHT_FARBEN)) assert.ok(hell(f) > 140, f);
    assert.deepEqual(Object.keys(DURCHSICHT_TAFEL), Object.keys(TAFEL_FARBEN));
    assert.equal(DURCHSICHT_TAFEL.flaeche, "#000000");
    const gefuellt = [];
    const ctx = { set fillStyle(v) { this._f = v; }, get fillStyle() { return this._f; }, fillRect() { gefuellt.push(this._f); },
      strokeRect() {}, fillText() {}, setLineDash() {}, _f: "" };
    tafelZeichnen(/** @type {any} */ (ctx), tafelLayout(tafelInhalt({})), null, DURCHSICHT_TAFEL);
    assert.equal(gefuellt[0], "#000000");
  });
});

describe("panel in AR", () => {
  const kopf = { x: 0, y: 1.6, z: 0, gier: 0 };
  it("is placed in front and below, then holds still until the head has turned or walked away", () => {
    const ort = tafelNachfuehren(kopf, null);
    assert.deepEqual([Math.abs(ort?.x ?? 1), ort?.z], [0, -TAFEL_AR.abstand_m]);
    assert.ok(ort && ort.y < kopf.y);
    assert.equal(tafelNachfuehren({ ...kopf, gier: 0.3 }, ort), null);
    assert.ok(tafelNachfuehren({ ...kopf, gier: 1 }, ort));
    assert.ok(tafelNachfuehren({ ...kopf, x: 1 }, ort));
  });
});

describe("hands only", () => {
  const sprechen = { zustand: "bereit" };
  it("offers a speak button and names no grip or face button", () => {
    const hand = tafelInhalt({ hand: true, sprechen });
    assert.ok(hand.knoepfe.some((k) => k.id === "sprechen"));
    assert.ok(!hand.zeilen.some((z) => /Griff|Abzug/.test(z.text)));
    const regler = tafelInhalt({ sprechen });
    assert.ok(!regler.knoepfe.some((k) => k.id === "sprechen"));
    assert.ok(regler.zeilen.some((z) => z.text.includes("Griff halten")));
  });
});
