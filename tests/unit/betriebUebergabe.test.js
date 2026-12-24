// Plan 2030 B2 — handover to operation: types, prefill, findings and the COBie workbook read back.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { betriebHinweise, betriebsTypen, cobieBlaetter, cobieXlsx, COBIE_SPALTEN, emailAus, wartungVorschlagen } from "@ifc/lib/betriebUebergabe.js";
import { leseArbeitsmappe, zellwert } from "@ava/lib/xlsxRead.js";

const el = (/** @type {string} */ ifcType, /** @type {string} */ name, mehr = {}) => ({ guid: `g-${name}`, ifcType, name, typ: null, storey: "EG", psets: {}, ...mehr });
const elemente = [
  el("IfcWall", "Wand 1"), el("IfcSpace", "Wohnen", { mengen: { area: 24.5 } }), el("IfcDoor", "Tür 1"), el("IfcDoor", "Tür 2"),
  el("IfcWindow", "=HYPERLINK(1)", { psets: { Pset_ManufacturerTypeInformation: { Manufacturer: "Muster GmbH", ModelReference: "F1" }, Pset_Warranty: { WarrantyStartDate: "2027-01-31", WarrantyEndDate: "2032-01-31" } }, storey: "" }),
];

describe("types", () => {
  it("groups by type, leaves structure and rooms out, reads the model's Psets", () => {
    const t = betriebsTypen(elemente, null);
    assert.deepEqual(t.map((x) => [x.name, x.elemente.length]), [["Tür", 2], ["=HYPERLINK(1)", 1]]);
    assert.deepEqual([t[1].angaben.hersteller, t[1].angaben.modell, t[1].angaben.gewaehrleistung_monate], ["Muster GmbH", "F1", 60]);
  });
  it("drops running and room numbers, keeps sizes", () => {
    const namen = ["Tisch 0.01", "Tisch 1.04-2", "Fenster 90/120", "Fenster 90/140"].map((n) => el("IfcFurniture", n));
    assert.deepEqual(betriebsTypen(namen, null).map((x) => x.name), ["Fenster 90/120", "Fenster 90/140", "Tisch"]);
  });
  it("entries of the person win; suggestions fill gaps only", () => {
    const layer = { typen: { "IfcDoor|Tür": { hersteller: "T", wartung_monate: 6 } } };
    const neu = wartungVorschlagen(betriebsTypen(elemente, layer), layer);
    assert.equal(neu.typen?.["IfcDoor|Tür"].wartung_monate, 6);
    assert.equal(neu.typen?.["IfcWindow|=HYPERLINK(1)"].wartung_monate, 24);
  });
  it("names what is missing", () => {
    const h = betriebHinweise({ typen: betriebsTypen(elemente, null), elemente, layer: {}, lieferungen: [{ log: 500, status: "geplant" }] });
    assert.equal(h.find((x) => x.text === "{n} Typen ohne Hersteller.")?.n, 1);
    assert.equal(h.find((x) => x.text === "{n} Bauteile ohne Geschoss.")?.n, 1);
    assert.ok(h.some((x) => x.text.includes("LoG 500")));
    assert.equal(emailAus({ contact: "Tel 1 · info@example.org | www" }), "info@example.org");
  });
});

describe("COBie workbook", () => {
  const layer = { abnahme: "2027-05-01", gewaehrleistung_monate: 48, typen: { "IfcDoor|Tür": { wartung_monate: 12 } } };
  const b = cobieBlaetter({ elemente, geschosse: ["EG", "OG"], layer, projekt: { name: "Haus" }, kontakt: { contact: "a@example.org" }, jetzt: new Date("2027-06-01T10:00:00Z") });
  it("keeps references valid: every component names an existing type, names are unique", () => {
    const typen = new Set(b.Type.map((x) => x.Name));
    assert.ok(b.Component.every((c) => typen.has(c.TypeName)) && b.Job.every((j) => typen.has(j.TypeName)));
    assert.equal(new Set(b.Component.map((c) => c.Name)).size, 3);
    assert.deepEqual(b.Floor.map((f) => f.Name), ["EG", "OG"]);
    assert.equal(b.Space[0].NetArea, 24.5);
    assert.deepEqual(b.Type.map((x) => x.WarrantyDurationParts), [48, 60]);
  });
  it("names the site for a location stored as text and as address and city (finding B2-1)", () => {
    const site = (/** @type {any} */ location) => cobieBlaetter({ elemente: [], projekt: { name: "Haus", location } }).Facility[0].SiteName;
    assert.equal(site("Musterstadt"), "Musterstadt");
    assert.equal(site({ address: "Musterweg 1", city: "Musterstadt", lat: 49, lng: 11 }), "Musterweg 1, Musterstadt");
    assert.equal(site({ address: "Musterweg 1, 12345 Musterstadt", city: "Musterstadt" }), "Musterweg 1, 12345 Musterstadt");
    assert.equal(site({ city: "Musterstadt" }), "Musterstadt");
    assert.deepEqual([site({ lat: 49, lng: 11 }), site(null)], ["", ""]);
  });
  it("only known columns are used", () => {
    for (const [blatt, zeilen] of Object.entries(b)) for (const z of zeilen) for (const k of Object.keys(z)) assert.ok(/** @type {any} */ (COBIE_SPALTEN)[blatt].includes(k), `${blatt}.${k}`);
  });
  it("reads back, and a foreign text never becomes a formula", () => {
    const wb = leseArbeitsmappe(cobieXlsx(b));
    const blatt = (/** @type {string} */ n) => /** @type {any} */ (wb.blaetter).find?.((/** @type {any} */ x) => x.name === n) ?? /** @type {any} */ (wb.blaetter)[n];
    assert.equal(zellwert(blatt("Type"), "A3"), " =HYPERLINK(1)");
    assert.equal(zellwert(blatt("Component"), "E2"), "n/a");
    assert.equal(zellwert(blatt("Job"), "L2"), 12);
  });
});
