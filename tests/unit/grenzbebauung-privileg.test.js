// Setback privilege for border garages / carports / ancillary buildings (BayBO Art. 6 Abs. 7), fix/projekt-daten-sync.
// Repro: the site check had no such role — a 6 x 6 m carport at the plot border produced setback conflicts
// ("Abstandsfläche reicht über die Grenze", and the main house's strip "trifft" the carport).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pruefen } from "@core/lib/massing/bloecke";
import { BAYBO_ART6_ABS7, istPrivilegRolle } from "@core/lib/massing/grenzbebauung";

// synthetic plot 25 x 28 m (x right, y down), metres
const GRENZE = [{ x: 0, y: 0 }, { x: 25, y: 0 }, { x: 25, y: 28 }, { x: 0, y: 28 }];
const HAUS = { id: "haus", cx: 9.5, cy: 10, breite: 11.4, tiefe: 10.2, drehung: 0, geschosse: 2 }; // keeps 3 m+ to the borders
const carport = (extra = {}) => ({ id: "carport", cx: 22, cy: 20, breite: 6, tiefe: 6, drehung: 0, geschosse: 1, ...extra }); // on the east border, 6 m long

describe("BayBO Art. 6 Abs. 7 privilege", () => {
  it("limits as verified: 3 m wall height, 9 m per border, 15 m in total", () => {
    assert.equal(BAYBO_ART6_ABS7.wandhoeheMax_m, 3);
    assert.equal(BAYBO_ART6_ABS7.jeGrenzeMax_m, 9);
    assert.equal(BAYBO_ART6_ABS7.gesamtMax_m, 15);
    assert.ok(istPrivilegRolle("carport") && istPrivilegRolle("garage") && istPrivilegRolle("nebenanlage"));
    assert.equal(istPrivilegRolle(""), false);
  });
  it("repro: without a role the carport at the border is a conflict", () => {
    const r = pruefen([HAUS, carport()], { grenze: GRENZE });
    assert.equal(r.je.carport.grenzKonflikt, true);
    assert.ok(r.konflikte >= 1);
    assert.equal(r.je.carport.privileg, null);
  });
  it("role carport (3 m wall, 6 m at one border) is privileged: no conflict, no own strips", () => {
    const r = pruefen([HAUS, carport({ rolle: "carport" })], { grenze: GRENZE });
    assert.equal(r.je.carport.privileg.privilegiert, true);
    assert.equal(r.je.carport.grenzKonflikt, false);
    assert.deepEqual(r.je.carport.streifen, []);
    assert.equal(r.je.haus.abstandZu.length, 0);
    assert.equal(r.konflikte, 0);
    assert.equal(r.grenzbebauung.gesamt_m, 6);
  });
  it("still flagged when the wall is higher than 3 m", () => {
    const r = pruefen([HAUS, carport({ rolle: "garage", wandhoehe: 3.4 })], { grenze: GRENZE });
    assert.equal(r.je.carport.privileg.privilegiert, false);
    assert.deepEqual(r.je.carport.privileg.gruende, ["wandhoehe"]);
    assert.equal(r.je.carport.grenzKonflikt, true);
  });
  it("still flagged when more than 9 m stand at one border", () => {
    const lang = { id: "lang", cx: 22, cy: 15, breite: 6, tiefe: 10, drehung: 0, geschosse: 1, rolle: "garage" }; // 10 m along the east border
    const r = pruefen([HAUS, lang], { grenze: GRENZE });
    assert.equal(r.je.lang.privileg.privilegiert, false);
    assert.ok(r.je.lang.privileg.gruende.includes("jeGrenze"));
  });
  it("the 15 m total over all borders: the block that crosses it is flagged", () => {
    const a = { id: "a", cx: 3, cy: 25, breite: 6, tiefe: 6, drehung: 0, geschosse: 1, rolle: "garage" }; // south-west corner: 6 + 6 m
    const b = { id: "b", cx: 22, cy: 5, breite: 6, tiefe: 6, drehung: 0, geschosse: 1, rolle: "nebenanlage" }; // north-east corner: 6 + 6 m
    const r = pruefen([a, b], { grenze: GRENZE });
    assert.equal(r.je.a.privileg.privilegiert, true);
    assert.equal(r.je.b.privileg.privilegiert, false);
    assert.deepEqual(r.je.b.privileg.gruende, ["gesamt"]);
  });
  it("authoritative plot area drives GRZ/GFZ; the polygon still decides inside/outside", () => {
    const r = pruefen([HAUS], { grenze: GRENZE, grundstueckM2: 680 });
    assert.equal(r.grundstueck, 680);
    assert.ok(Math.abs(r.grz - (11.4 * 10.2) / 680) < 1e-9);
  });
});
