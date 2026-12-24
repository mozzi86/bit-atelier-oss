import { it } from "node:test";
import assert from "node:assert/strict";
import { artenVon, obergeschosse } from "@designer/lib/bauteil4d";
import { programmSummen, nutzungWechseln, autoStack } from "@core/lib/spaceProgram";
import { zugriffLaedt } from "@core/lib/zugriffErmitteln";

it("keeps building identifiers out of floor lists", () => {
  for (const prefix of ["Trakt", "Kern", "Gebäudeteil", "Treppe", "Geb.", "Bauabschn.", "Flügel", "Aufgang"]) {
    assert.deepEqual(obergeschosse({ name: prefix + " 1 - 3. OG Mauerwerk" }), [3], prefix);
    assert.deepEqual(obergeschosse({ name: prefix + " 1, 2. OG" }), [2], prefix);
  }
  assert.deepEqual(obergeschosse({ name: "1-3 OG" }), [1, 2, 3]);
});
it("keeps floor numbers with hyphenated locations", () => {
  for (const suffix of ["-West", "-Süd", "–Nord", "-BA2", "-Achse 5"])
    assert.deepEqual(obergeschosse({ name: "OG1" + suffix }), [1], suffix);
});
it("distinguishes incidental services from the work itself", () => {
  assert.deepEqual(artenVon({ name: "Rohbau EG inkl. HLS-Schlitze", trade: "Rohbau" }), ["wand", "stuetze", "decke", "treppe"]);
  assert.deepEqual(artenVon({ name: "Mauerwerk EG inkl. HLS-Schlitze" }), ["wand"]);
  assert.deepEqual(artenVon({ name: "Leitungen Decke EG" }), []);
  assert.deepEqual(artenVon({ name: "Rohbau EG inkl. HLS-Schlitze", trade: "TGA" }), []);
});
it("adds separate programme rows and preserves missing defaults", () => {
  assert.deepEqual(programmSummen([]), { wohnflaeche: null, stellplaetze: null });
  assert.deepEqual(programmSummen([{ use: "parken", count: 10, ug: true }, { use: "parken", count: 2, ug: false },
    { use: "wohnen", area: 40, count: 2 }, { use: "wohnen", area: 80, count: 1 }]), { wohnflaeche: 160, stellplaetze: 12 });
});
it("drops the imported basement preference only on a change of use", () => {
  const row = { use: "parken", area: 30, count: 1, ug: true };
  assert.equal(nutzungWechseln(row, "parken"), row);
  const next = nutzungWechseln(row, "wohnen");
  assert.equal(autoStack([next], 100, 0.8, 1).floors[0].used, 0);
  assert.equal(row.ug, true);
});
it("stops showing loading after a failed access request", () => {
  assert.equal(zugriffLaedt(null, null), true);
  assert.equal(zugriffLaedt(null, "Fehler"), false);
  assert.equal(zugriffLaedt({}, null), false);
  assert.equal(zugriffLaedt({}, "Fehler"), false);
});
