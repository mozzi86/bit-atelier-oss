// Living area after WoFlV from the generated rooms (run-B review round 3, finding 1).
// Repro (synthetic "Test-EFH-B", 11.40 x 10.20 m = 116.28 m² footprint = BGF outline, 2 storeys): the workshop showed
// "221,1 m² Pauschale → 221,1 m² WoFlV" = 95 % of the BGF above ground (232.6 m²). The room zones tile the WHOLE footprint (the
// outer line of the building, the BGF basis) and were summed as if they were clear room areas: no exterior wall, no partition was
// deducted — only the two stair zones were left out.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { woflvAusRaeumen, nettoFlaecheZone, hatRaumZonen } from "@designer/lib/woflvRaeume";
import { tesseliere, effektiveRegeln } from "@designer/lib/tesselierung";
import { efhUmstellenPatch } from "@designer/lib/werkstattProjektAbgleich";
import { einheitenAnreichern } from "@designer/lib/werkstattDefaults";
import { werkstattWaende } from "@core/lib/werkstattBauteile.js";

const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
const haus = tesseliere({ footprintM: FP, storeys: 2, typ: "efh", einheiten: einheitenAnreichern(efhUmstellenPatch().einheiten), raumzonen: true, regeln: effektiveRegeln({}) });
const waende = werkstattWaende(haus.zonen, { storeyHeight: 2.8 });
const efh = (extra = {}) => woflvAusRaeumen({ zonen: haus.zonen, we: "WE 0-1", waende, lichteHoehe: () => 2.45, ...extra });

describe("nettoFlaecheZone", () => {
  it("rectangle: exact inward offset (exterior wall full, partition half)", () => {
    const z = { name: "R", level: 0, points: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }] };
    const w = [
      { level: 0, huelle: true, dicke_m: 0.365, zonen: ["R"], a: { x: 0, z: 0 }, b: { x: 4, z: 0 } },
      { level: 0, huelle: true, dicke_m: 0.365, zonen: ["R"], a: { x: 0, z: 0 }, b: { x: 0, z: 3 } },
      { level: 0, huelle: false, dicke_m: 0.115, zonen: ["R", "S"], a: { x: 4, z: 0 }, b: { x: 4, z: 3 } },
    ];
    const n = nettoFlaecheZone(z, w);
    assert.ok(Math.abs(n.netto_m2 - (4 - 0.365 - 0.0575) * (3 - 0.365)) < 1e-6, String(n.netto_m2));
    assert.ok(Math.abs(n.brutto_m2 - n.netto_m2 - n.wand_m2) < 1e-9);
  });
  it("no walls: netto = brutto", () => {
    const z = { name: "R", level: 0, points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }] };
    assert.equal(nettoFlaecheZone(z, []).netto_m2, 4);
  });
});

describe("woflvAusRaeumen — EFH 11.40 x 10.20 m, 2 storeys", () => {
  it("repro: the zones alone sum to the BGF minus the stairs (the old 221 m²)", () => {
    const r = efh();
    assert.ok(Math.abs(r.brutto_m2 - 232.56) < 0.05, String(r.brutto_m2));
  });
  it("WoFlV from net rooms is plausible: 170–190 m² (not 95 % of BGF)", () => {
    const r = efh();
    assert.ok(r.wohnflaeche_m2 >= 170 && r.wohnflaeche_m2 <= 190, String(r.wohnflaeche_m2));
    assert.ok(r.wohnflaeche_m2 / 232.56 < 0.85);
  });
  it("transparent breakdown: brutto − walls − stairs − height = WoFlV", () => {
    const r = efh();
    assert.ok(r.wand_m2 > 25 && r.wand_m2 < 45, String(r.wand_m2));
    assert.ok(r.treppe_m2 > 6 && r.treppe_m2 < 12, String(r.treppe_m2));
    assert.ok(Math.abs(r.brutto_m2 - r.wand_m2 - r.treppe_m2 - r.hoehe_m2 - r.wohnflaeche_m2) < 1e-6);
    assert.equal(r.treppen.length, 2);
    assert.match(r.treppenGrund, /§ 3 Abs\. 3 Nr\. 2/);
  });
  it("§ 4 Nr. 1/2: clear height < 2 m counts half, < 1 m not at all", () => {
    const voll = efh().wohnflaeche_m2;
    const og = efh().raeume.filter((x) => x.level === 1).reduce((s, x) => s + x.netto_m2, 0);
    const halb = efh({ lichteHoehe: (l) => (l === 1 ? 1.8 : 2.45) });
    assert.ok(Math.abs(voll - halb.wohnflaeche_m2 - og / 2) < 1e-6);
    const null1 = efh({ lichteHoehe: (l) => (l === 1 ? 0.9 : 2.45) });
    assert.ok(Math.abs(voll - null1.wohnflaeche_m2 - og) < 1e-6);
  });
  it("unknown heights count fully and say so", () => {
    const r = efh({ lichteHoehe: () => null });
    assert.equal(r.hoehe_m2, 0);
    assert.ok(r.raeume.every((x) => x.faktor === 1 && x.lichteHoehe_m === null));
  });
});

describe("hatRaumZonen", () => {
  it("rooms (zones with a room kind) vs. bands without rooms", () => {
    assert.equal(hatRaumZonen(haus.zonen, "WE 0-1"), true);
    assert.equal(hatRaumZonen([{ we: "WE 0-1", name: "Haus 0-1 ·WT", level: 0, points: FP }], "WE 0-1"), false);
  });
});
