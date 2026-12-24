// Unit tests of planPaket.js (package "Alle Formate", 23.12.2026) and the additive DXF options it uses. The package is built from the
// real sheet graphics of a synthetic house ("Prüfmodell A") and read back from the ZIP.
import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { planPaket, paketName, dateiTeil } from "@designer/lib/planPaket.js";
import { grundrissDxfDaten, dxfDatei } from "@designer/lib/dxfPlaene.js";
import { planGrafik, schnittGrafik, plansatzPdf } from "@designer/lib/vektorPlan";
import { createBuildingModel } from "@core/lib/buildingModel";
import { dxfLesen, dxfPaare } from "@core/lib/plan/dxfLesen.js";

const DATUM = new Date(2026, 11, 23, 9, 30);
const model = createBuildingModel({ footprintM: [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }], storeys: 2, storeyHeight: 2.9 });
const wohnung = { art: "poly", pts: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 2 }, { x: 0, z: 2 }], fill: "#bfdbfe", stroke: "#1d4ed8", breite_mm: 0.18, ebene: "wohnung" };
const kaminInnen = { art: "poly", pts: [{ x: 1, z: 1 }, { x: 1.2, z: 1 }, { x: 1.2, z: 1.2 }, { x: 1, z: 1.2 }], fill: "#ffffff", stroke: "#18181b", breite_mm: 0.18, ebene: "kamin" };
const kote = { art: "text", x: 0, z: 0, text: "+0,00", groesse_mm: 2.5, ebene: "kote" };

/** The sheets of a small plan set; elevation / isometry / exposé only need a graphic the PDF writer accepts. */
function blaetterBauen() {
  const eg = planGrafik({ model, level: 0, massstab: 50 });
  const eg2 = { ...eg, elemente: [...eg.elemente, wohnung, kaminInnen] };
  const s = schnittGrafik({ model, storeyHeight: 2.9, massstab: 50, achse: "x" });
  const s2 = { ...s, elemente: [...s.elemente, kote] };
  return [["Grundriss EG", eg2], ["Schnitt A-A", s2], ["Ansicht Süd", eg], ["Isometrie", eg], ["Exposé", eg]]
    .map(([planinhalt, grafik]) => ({ planinhalt: String(planinhalt), grafik, massstab: 50, ableitungsVermerk: null }));
}
async function paket(/** @type {any} */ anders = {}) {
  const blaetter = anders.blaetter ?? blaetterBauen();
  const satz = await plansatzPdf(blaetterBauen(), { projekt: "Prüfmodell A", datum: "23.12.2026", modellstand: null });
  return planPaket({ projekt: "Prüfmodell A", datum: DATUM, satz, blaetter, massstab: 50, modellstand: null, ifc: { text: "ISO-10303-21;\nEND-ISO-10303-21;\n", hinweise: ["Hinweis eins", "Hinweis zwei"] }, ...anders });
}
/** @param {string} text DXF text @returns {number} number of SOLID entities (filled faces) */
const solids = (text) => dxfPaare(text).paare.filter((p) => p.code === 0 && p.wert === "SOLID").length;

test("Dateinamen: Umlaute ausgeschrieben, keine Sonderzeichen", () => {
  assert.equal(dateiTeil("Ansicht Süd"), "Ansicht_Sued");
  assert.equal(dateiTeil("Exposé / Straße"), "Expose_Strasse");
  assert.equal(dateiTeil("../../x"), "x");
  assert.equal(dateiTeil("Su\u0308d"), "Sued", "zerlegtes ü (NFD)");
  assert.equal(paketName("Prüfmodell A", DATUM), "Pruefmodell_A_Plaene_2026-12-23.zip");
  assert.equal(paketName("", DATUM), "Projekt_Plaene_2026-12-23.zip");
});

test("Paket: PDF, DXF je Grundriss und Schnitt, IFC, LIESMICH", async () => {
  const p = await paket();
  const z = unzipSync(p.bytes);
  assert.deepEqual(Object.keys(z).sort(), ["DXF/01_Grundriss_EG.dxf", "DXF/02_Schnitt_A-A.dxf", "IFC/Pruefmodell_A.ifc", "LIESMICH.txt", "PDF/Pruefmodell_A_Plansatz_1-50.pdf"].sort());
  assert.deepEqual([...p.dateien].sort(), Object.keys(z).sort());
  assert.equal(strFromU8(z["PDF/Pruefmodell_A_Plansatz_1-50.pdf"].slice(0, 4)), "%PDF");
  assert.match(strFromU8(z["IFC/Pruefmodell_A.ifc"]), /^ISO-10303-21/);
  for (const [pfad, name] of [["DXF/01_Grundriss_EG.dxf", "Grundriss EG"], ["DXF/02_Schnitt_A-A.dxf", "Schnitt A-A"]]) {
    const text = strFromU8(z[pfad], true);
    assert.ok(text.includes(`BIT-Atelier ${name} - Pr`), `${pfad}: Blattname im Kommentar`);
    assert.equal(dxfLesen(text).fehler, null, pfad);
    assert.ok(dxfLesen(text).polylinien.length > 0, pfad);
  }
  assert.ok(strFromU8(z["DXF/02_Schnitt_A-A.dxf"], true).includes("A_KOTE"), "Höhenkoten auf eigener Ebene");
});

test("jedes Blatt steht als DXF da oder unter „Nicht enthalten“ mit Grund; DWG immer", async () => {
  const p = await paket();
  const roh = unzipSync(p.bytes)["LIESMICH.txt"];
  const text = strFromU8(roh);
  assert.ok(roh[0] === 0xef && roh[1] === 0xbb && roh[2] === 0xbf && !/[^\r]\n/.test(text), "BOM und CRLF");
  const fehlt = text.slice(text.indexOf("Nicht enthalten"));
  for (const b of blaetterBauen()) {
    const da = p.dateien.some((d) => d.startsWith("DXF/") && d.includes(dateiTeil(b.planinhalt)));
    assert.equal(da, !fehlt.includes(`- ${b.planinhalt}, DXF: `), b.planinhalt);
  }
  assert.match(fehlt, /DWG: eigener DWG-Schreiber in Vorbereitung/);
  for (const h of ["Hinweis eins", "Hinweis zwei"]) assert.ok(text.includes(h), "alle IFC-Hinweise, nicht nur der erste");
  assert.match(p.meldung, /5 Blättern, 2 DXF\. IFC enthalten\./);
});

test("Weiß und Wohnungsfarbe werden im Paket kein graues SOLID; ohne die Option bleibt das Einzel-DXF wie bisher", () => {
  const g = { bbox: { x0: 0, z0: 0, x1: 2, z1: 2 }, elemente: [wohnung, kaminInnen, { ...wohnung, fill: "#3f3f46", ebene: "wand" }] };
  assert.equal(solids(dxfDatei(grundrissDxfDaten(g, { nurBauteilFuellung: true })).text), 1, "nur die Wand");
  assert.equal(solids(dxfDatei(grundrissDxfDaten(g, {})).text), 3);
});

test("Schnitt: geschnittene Decke und Dach durchgezogen, im Grundriss weiter gestrichelt", () => {
  const g = { bbox: { x0: 0, z0: 0, x1: 2, z1: 2 }, elemente: [{ ...wohnung, fill: null, ebene: "decke" }, { ...wohnung, fill: null, ebene: "dach" }] };
  const typ = (/** @type {any} */ opt) => grundrissDxfDaten(g, opt).ebenen.map((e) => [e.name, e.linientyp]);
  assert.deepEqual(typ({ schnitt: true }), [["A_DECKE", undefined], ["A_DACH", undefined]]);
  assert.deepEqual(typ({}), [["A_DECKE", "STRICH"], ["A_DACH", "STRICHPUNKT"]]);
});

test("IFC scheitert: Paket kommt ohne IFC, Grund in LIESMICH und Meldung", async () => {
  const p = await paket({ ifc: { fehler: "Testfehler" }, kettenFehler: 2 });
  assert.ok(!p.dateien.some((d) => d.startsWith("IFC/")));
  assert.match(strFromU8(unzipSync(p.bytes)["LIESMICH.txt"]), /- Modell, IFC: Testfehler/);
  assert.match(p.meldung, /IFC fehlt: Testfehler/);
  assert.match(p.meldung, /2 Maßkette/);
});

test("ein leeres DXF-Blatt wird genannt, nicht still weggelassen", async () => {
  const p = await paket({ blaetter: [{ planinhalt: "Grundriss EG", massstab: 50, grafik: { elemente: [], bbox: null } }] });
  assert.ok(p.fehlt.some((f) => f.blatt === "Grundriss EG" && f.format === "DXF"));
  assert.match(p.meldung, /DXF fehlt für: Grundriss EG/);
});

test("gespeicherte Ausschnitte stehen einzeln unter „Nicht enthalten“", async () => {
  const p = await paket({ ausschnitte: [{ titel: "EG Bad", typ: "grundriss" }, { titel: "Schnitt Treppe", typ: "schnitt" }] });
  const text = strFromU8(unzipSync(p.bytes)["LIESMICH.txt"]);
  const fehlt = text.slice(text.indexOf("Nicht enthalten"));
  assert.match(fehlt, /- Ausschnitt „EG Bad“, PDF und DXF: .+/);
  assert.match(fehlt, /- Ausschnitt „Schnitt Treppe“, PDF: .+/);
  assert.ok(!strFromU8(unzipSync((await paket()).bytes)["LIESMICH.txt"]).includes("Ausschnitt"), "ohne Ausschnitte kein Satz dazu");
});
