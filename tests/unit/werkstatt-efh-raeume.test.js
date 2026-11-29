// "Auf Einfamilienhaus umstellen" produces a house WITH rooms in the model (run-B review, finding 3).
// Repro (synthetic "Test-EFH-B", 11.40 x 10.20 m, 2 storeys): the button only switched the access type to "efh". The unit mix
// stayed the flat mix (2-/3-/4-room flats) and the tessellation was not applied, so the store got no zones: the workshop showed the
// empty 116 m² shell and the massing studio "Keine Räume im Modell".
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { efhUmstellenPatch } from "@designer/lib/werkstattProjektAbgleich";
import { WERKSTATT_TYPEN } from "@designer/lib/wohnungsTypen";
import { WERKSTATT_DEFAULT, einheitenAnreichern } from "@designer/lib/werkstattDefaults";
import { tesseliere, effektiveRegeln } from "@designer/lib/tesselierung";
import { pruefeAlle } from "@designer/lib/raumQualitaet";

const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
const BB = { minX: -5.7, maxX: 5.7, minZ: -5.1, maxZ: 5.1 };
const raeume = (zonen, level) => zonen.filter((z) => z.level === level).map((z) => String(z.name).replace(/ (EG|OG \d+)( \d+)? \(WE 0-1\) ·WT$/, ""));
const haus = (cfg) => tesseliere({ footprintM: FP, storeys: 2, typ: cfg.typ, einheiten: einheitenAnreichern(cfg.einheiten), raumzonen: true, regeln: effektiveRegeln({}) });

describe("efhUmstellenPatch", () => {
  it("switches to EFH, takes the house type and applies the tessellation", () => {
    const p = efhUmstellenPatch();
    assert.equal(p.typ, "efh");
    assert.equal(p.angewendet, true);
    assert.deepEqual(p.einheiten.map((e) => e.key), ["efh-haus"]);
  });
  it("the house type is a catalogue type (rehydration enriches it)", () => {
    assert.ok(WERKSTATT_TYPEN.some((t) => t.key === "efh-haus" && t.nutzung === "wohnen"));
  });
  it("repro: the old switch kept the flat mix — only one bedroom upstairs", () => {
    const alt = haus({ ...WERKSTATT_DEFAULT, typ: "efh" });
    assert.equal(raeume(alt.zonen, 1).filter((n) => /Schlaf|Kind|Eltern/.test(n)).length, 1);
  });
});

describe("EFH floor plan after the switch", () => {
  const cfg = { ...WERKSTATT_DEFAULT, ...efhUmstellenPatch() };
  const r = haus(cfg);
  it("EG: living/dining, kitchen, WC, hall, stairs, utility (HWR)", () => {
    const eg = raeume(r.zonen, 0);
    for (const n of ["Wohnen/Essen", "Küche", "Gäste-WC", "Diele", "Treppe", "HWR"]) assert.ok(eg.includes(n), `${n} in ${eg}`);
  });
  it("OG: three bedrooms, bath, hall, stairs", () => {
    const og = raeume(r.zonen, 1);
    for (const n of ["Eltern", "Kind 1", "Kind 2", "Bad", "Diele", "Treppe"]) assert.ok(og.includes(n), `${n} in ${og}`);
  });
  it("room quality: no failures, no warnings on the 11.40 x 10.20 m house", () => {
    const q = pruefeAlle(r.zonen, { bbox: BB, regeln: effektiveRegeln({}) });
    assert.equal(q.length, 1);
    assert.deepEqual({ fail: q[0].zaehler.fail, warn: q[0].zaehler.warn }, { fail: 0, warn: 0 }, JSON.stringify(q[0].eintraege.filter((e) => e.stufe !== "ok")));
  });
  it("no unplaced demand, no layout notes", () => {
    assert.equal(r.restNachfrage_m2, 0);
    assert.deepEqual(r.hinweise, []);
  });
});
