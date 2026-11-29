// Unit card in the workshop (D-BW-02 follow-up): showed the catalogue values "Einfamilienhaus (Regelgrundriss) · 4 Zi · 140 m²" while the
// WoFlV card computed 185,2 m² from the generated rooms. The card now reads the same WoFlV-from-rooms result; catalogue values only
// without rooms (labelled). Also: the Bauteile line follows D-BW-02 (walls lie inside, footprint = outer edge).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { woflvAusRaeumen, zimmerAusRaeumen, einheitKennzahlen, WOHNKUECHE_MIN_M2 } from "@designer/lib/woflvRaeume";
import { tesseliere, effektiveRegeln } from "@designer/lib/tesselierung";
import { efhUmstellenPatch } from "@designer/lib/werkstattProjektAbgleich";
import { einheitenAnreichern } from "@designer/lib/werkstattDefaults";
import { werkstattWaende } from "@core/lib/werkstattBauteile.js";

const FP = [{ x: -5.7, z: -5.1 }, { x: 5.7, z: -5.1 }, { x: 5.7, z: 5.1 }, { x: -5.7, z: 5.1 }];
const einheiten = einheitenAnreichern(efhUmstellenPatch().einheiten);
const haus = tesseliere({ footprintM: FP, storeys: 2, typ: "efh", einheiten, raumzonen: true, regeln: effektiveRegeln({}) });
const netto = woflvAusRaeumen({ zonen: haus.zonen, we: "WE 0-1", waende: werkstattWaende(haus.zonen, { storeyHeight: 2.8 }), lichteHoehe: () => 2.45 });

describe("zimmerAusRaeumen", () => {
  it("EFH: living/dining + parents + 2 children = 4 rooms (kitchen, bath, WC, hall, HWR, storage, stairs do not count)", () => {
    const z = zimmerAusRaeumen(netto.raeume);
    assert.equal(z.anzahl, 4);
    assert.deepEqual(z.namen.map((n) => n.replace(/ (EG|OG 1).*$/, "")).sort(), ["Eltern", "Kind 1", "Kind 2", "Wohnen/Essen"]);
  });
  it("a kitchen counts only as a Wohnküche from the threshold on", () => {
    const k = (m2) => zimmerAusRaeumen([{ name: "K", art: "kueche", netto_m2: m2 }]).anzahl;
    assert.equal(k(WOHNKUECHE_MIN_M2 - 0.1), 0);
    assert.equal(k(WOHNKUECHE_MIN_M2), 1);
  });
  it("never counts sanitary, hall, storage, stairs", () => {
    const r = ["sanitaer", "flur", "abstell", "treppe"].map((art) => ({ name: art, art, netto_m2: 30 }));
    assert.equal(zimmerAusRaeumen(r).anzahl, 0);
  });
});

describe("einheitKennzahlen", () => {
  const eintrag = einheiten[0];
  it("with rooms: area and room count from the rooms (same value as the WoFlV card)", () => {
    const k = einheitKennzahlen(eintrag, [{ we: "WE 0-1", typKey: eintrag.key, methode: "raeume", wohnflaeche_m2: netto.wohnflaeche_m2, netto }]);
    assert.equal(k.quelle, "raeume");
    assert.ok(Math.abs(k.flaeche_m2 - netto.wohnflaeche_m2) < 1e-9);
    assert.ok(k.flaeche_m2 > 180 && k.flaeche_m2 < 190, String(k.flaeche_m2));
    assert.equal(k.zimmer, 4);
    assert.equal(k.we, 1);
  });
  it("without rooms: catalogue values, labelled", () => {
    const k = einheitKennzahlen(eintrag, [{ we: "WE 0-1", typKey: eintrag.key, methode: "pauschale", wohnflaeche_m2: 221 }]);
    assert.equal(k.quelle, "katalog");
    assert.equal(k.flaeche_m2, 140);
    assert.equal(k.zimmer, 4);
  });
  it("several units of one type: mean area, room count range", () => {
    const a = { typKey: "x", methode: "raeume", wohnflaeche_m2: 60, netto: { raeume: [{ name: "W", art: "aufenthalt", netto_m2: 20 }] } };
    const b = { typKey: "x", methode: "raeume", wohnflaeche_m2: 80, netto: { raeume: [{ name: "W", art: "aufenthalt", netto_m2: 20 }, { name: "S", art: "aufenthalt", netto_m2: 12 }] } };
    const k = einheitKennzahlen({ key: "x", flaeche_m2: 70, zimmer: 2 }, [a, b]);
    assert.equal(k.flaeche_m2, 70); assert.equal(k.zimmer, "1–2"); assert.equal(k.we, 2);
  });
});

describe("D-BW-02 wording in the workshop", () => {
  const src = fs.readFileSync(new URL("../../packages/nova-designer/src/components/WohnungsWerkstatt.jsx", import.meta.url), "utf8");
  it("no longer says the walls lie outside / living area unchanged", () => {
    assert.doesNotMatch(src, /Wände liegen außen/);
    assert.match(src, /Wände liegen innen/);
  });
  it("the footprint = outer edge is a decision (D-BW-02), not an [ASSUMED]", () => {
    assert.doesNotMatch(src, /Außenkante \[ASSUMED\]/);
  });
});
