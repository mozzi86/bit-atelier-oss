// Project typology + dwellings as ONE source (PROPOSAL, fix/projekt-daten-sync open questions 4/5).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { projektTypologie, typologiePatch, WERKSTATT_TYP_FUER } from "@designer/lib/projektTypologie";
import { empfehleErschliessung } from "@designer/lib/tesselierung";
import { werkstattProjektAbgleich } from "@designer/lib/werkstattProjektAbgleich";
import { variantenRahmen } from "@designer/lib/generativeVarianten";

describe("projektTypologie", () => {
  it("project fields win", () => {
    assert.deepEqual(projektTypologie({ typologie: "mfh", wohneinheiten: 6 }, { kennzahlen_hand: { wohneinheiten: 3 } }), { typologie: "mfh", wohneinheiten: 6, quelle: "projekt" });
  });
  it("migration fallback: kennzahlen_hand.wohneinheiten", () => {
    assert.deepEqual(projektTypologie({}, { kennzahlen_hand: { wohneinheiten: 1 } }), { typologie: null, wohneinheiten: 1, quelle: "kennzahlen_hand" });
  });
  it("an EFH without a count has 1 dwelling; unknown typology is ignored", () => {
    assert.deepEqual(projektTypologie({ typologie: "efh" }), { typologie: "efh", wohneinheiten: 1, quelle: "typologie" });
    assert.equal(projektTypologie({ typologie: "villa" }).typologie, null);
    assert.deepEqual(projektTypologie(null), { typologie: null, wohneinheiten: null, quelle: null });
  });
  it("editor patch", () => {
    assert.deepEqual(typologiePatch({ typologie: "efh", wohneinheiten: "1" }), { typologie: "efh", wohneinheiten: 1 });
    assert.deepEqual(typologiePatch({ typologie: "", wohneinheiten: "" }), { typologie: null, wohneinheiten: null });
    assert.equal(WERKSTATT_TYP_FUER.efh, "efh");
  });
});

describe("readers", () => {
  it("empfehleErschliessung suggests 'efh' for an EFH typology or 1 dwelling; unchanged without", () => {
    assert.deepEqual(empfehleErschliessung(10.2).typen, ["spaenner", "reihenhaus"]);
    assert.equal(empfehleErschliessung(10.2, { typologie: "efh" }).typen[0], "efh");
    assert.equal(empfehleErschliessung(10.2, { wohneinheiten: 1 }).typen[0], "efh");
    assert.equal(empfehleErschliessung(15, { wohneinheiten: 1 }).typen[0], "efh");
    assert.deepEqual(empfehleErschliessung(15, { typologie: "mfh", wohneinheiten: 6 }).typen, ["mittelflur", "mfh"]);
  });
  it("workshop hint suggests the typology's type", () => {
    const a = werkstattProjektAbgleich({ typ: "mittelflur", weAnzahl: 4, wohneinheitenProjekt: 1, typologie: "efh" });
    assert.equal(a.vorschlagTyp, "efh");
    const b = werkstattProjektAbgleich({ typ: "mittelflur", weAnzahl: 4, wohneinheitenProjekt: 3, typologie: "rh" });
    assert.equal(b.vorschlagTyp, "reihenhaus");
  });
  it("variant generator: EFH typology fixes 1 dwelling", () => {
    const r = variantenRahmen({ metrics: { bgf: 233, storeys: 2 }, typologie: "efh" });
    assert.equal(r.wohneinheitenFest, 1);
  });
});
