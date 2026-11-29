// Room-quality preset label (run-B review round 3, finding 2): the workshop showed "[ASSUMED Büro-Vorgabe]" over the room quality of a
// single-family house. The rules are the residential ones (WOHNUNGS_REGELN) — the label was fixed text; "Büro" read as office use.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { raumQualitaetVorgabe, mindestflaeche } from "@designer/lib/raumQualitaet";
import { wohnungsRegeln, effektiveRegeln, tesseliere } from "@designer/lib/tesselierung";
import { efhUmstellenPatch } from "@designer/lib/werkstattProjektAbgleich";
import { einheitenAnreichern } from "@designer/lib/werkstattDefaults";
import { pruefeAlle } from "@designer/lib/raumQualitaet";

describe("raumQualitaetVorgabe", () => {
  it("residential units (EFH, MFH) → Wohn-Vorgabe", () => {
    assert.equal(raumQualitaetVorgabe(["wohnen"]).key, "wohnen");
    assert.equal(raumQualitaetVorgabe(["wohnen"]).label, "Wohn-Vorgabe");
    assert.equal(raumQualitaetVorgabe(["wohnen", "wohnen"]).label, "Wohn-Vorgabe");
  });
  it("never the office label", () => {
    for (const n of [[], ["wohnen"], ["wohnen", "gewerbe"], ["gewerbe"]]) assert.doesNotMatch(raumQualitaetVorgabe(n).label, /Büro/);
  });
  it("mixed / commercial: says the residential rules are applied", () => {
    assert.equal(raumQualitaetVorgabe(["wohnen", "gewerbe"]).key, "gemischt");
    assert.match(raumQualitaetVorgabe(["wohnen", "gewerbe"]).label, /^Wohn-Vorgabe/);
    assert.equal(raumQualitaetVorgabe(["gewerbe"]).key, "gewerbe");
  });
});

describe("room minimum message", () => {
  it("names the residential preset", () => {
    const r = mindestflaeche({ name: "R", art: "aufenthalt", flaeche_m2: 8, points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 2 }, { x: 0, z: 2 }] }, wohnungsRegeln(effektiveRegeln({})));
    assert.equal(r.stufe, "fail");
    assert.match(r.text, /\[ASSUMED Wohn-Vorgabe\]/);
  });
});

describe("EFH room quality counts", () => {
  it("Test-EFH 11.40 x 10.20, 2 storeys: 0 fail / 0 warn", () => {
    const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
    const h = tesseliere({ footprintM: FP, storeys: 2, typ: "efh", einheiten: einheitenAnreichern(efhUmstellenPatch().einheiten), raumzonen: true, regeln: effektiveRegeln({}) });
    const z = pruefeAlle(h.zonen, { regeln: effektiveRegeln({}) }).reduce((s, q) => ({ ok: s.ok + (q.zaehler.ok || 0), warn: s.warn + (q.zaehler.warn || 0), fail: s.fail + (q.zaehler.fail || 0) }), { ok: 0, warn: 0, fail: 0 });
    console.log("EFH room quality", JSON.stringify(z));
    assert.equal(z.fail, 0); assert.equal(z.warn, 0); assert.ok(z.ok > 0);
  });
});
