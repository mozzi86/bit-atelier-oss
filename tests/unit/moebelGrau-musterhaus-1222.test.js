// Musterhaus 22.12.2026: furniture stands out against white walls — wardrobes have doors and handles, appliances stay white.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { moebelArt, moebelKoerper } from "@designer/lib/exposeMoebel.js";
import { moebelById } from "@designer/lib/moebel.js";

/** @param {any} def */
const koerper = (def) => { /** @type {any[][]} */ const aus = []; moebelKoerper(def, (...a) => aus.push(a)); return aus; };

describe("furniture look (Musterhaus 22.12.2026)", () => {
  it("wardrobes are their own kind, shelves and kitchen units keep theirs", () => {
    for (const id of ["schrank_100", "schrank_250", "schrank_300"]) assert.equal(moebelArt(moebelById(id)), "kleiderschrank", id);
    assert.equal(moebelArt(moebelById("regal")), "regal");
    assert.equal(moebelArt({ id: "x", name: "Unterschrank" }), "kueche");
    assert.equal(moebelArt({ id: "x", name: "Hochschrank" }), "kuehlschrank");
  });
  it("a wardrobe 2.40 m wide has five doors with a handle each, inside its own rectangle", () => {
    const q = koerper({ ...moebelById("schrank_250"), b: 2.4, t: 0.6 });
    assert.equal(q.filter(([mk]) => mk === "schwarz").length, 5);
    assert.equal(q.filter(([mk, a0, a1]) => mk === "sockelleiste" && a1 - a0 < 0.01).length, 4, "joints between five doors");
    for (const [, a0, a1, h0, h1, d0, d1] of q) {
      assert.ok(a0 >= -1.2 - 1e-9 && a1 <= 1.2 + 1e-9 && d0 >= -0.3 - 1e-9 && d1 <= 0.3 + 1e-9, "inside the plan rectangle");
      assert.ok(h0 >= 0 && h1 <= 2.0 && a1 > a0 && h1 > h0 && d1 > d0);
    }
  });
  it("washing machine and storage tank do not take the furniture grey", () => {
    for (const id of ["pufferspeicher", "waermepumpe_innen"]) assert.ok(!koerper(moebelById(id)).some(([mk]) => mk === "front"), id);
  });
});
