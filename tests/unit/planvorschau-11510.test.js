// 115-10: plan type per plan with its title block (D-115-42) and the demolition line x — x — x (D-115-44).
//  - abbruchLinie.js: crosses evenly along an outline, pitch/size from mm on paper, one cross at least, none for bad input;
//  - planGrafik / schnittGrafik: an element shown as Abbruch gets crosses on layer "abbruch", other statuses and a plan without
//    lens get none;
//  - DXF: the crosses are LINE entities on A_ABBRUCH (read back, PLAN-04), the plan type is text on A_PLANKOPF plus a comment;
//  - planart.js: register, normalising, title-block content per type, discipline, block height, plan key, storage in ansicht_layer;
//  - vector PDF: the plan type block makes the reserved height grow, the sheet stays a DIN sheet; without it byte-identical;
//  - plankopf.js (stand-alone title block): rows follow the plan type, without it unchanged.
// Placeholders only (NDA): no real project, client or office names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { planGrafik, schnittGrafik, blattLayout, vektorPlanPdf, plansatzPdf } from "@designer/lib/vektorPlan";
import { grundrissDxfDaten, dxfDatei } from "@designer/lib/dxfPlaene.js";
import { dxfPaare } from "@core/lib/plan/dxfLesen.js";
import { createBuildingModel } from "@core/lib/buildingModel";
import { brilleVon } from "@core/lib/plan/brillen.js";
import { abbruchKreuze, abbruchKreuzeImMassstab, istAbbruch, ABBRUCH_KREUZ_MM } from "@core/lib/plan/abbruchLinie.js";
import { PLANARTEN, PLANART_SCHLUESSEL, FACHRICHTUNGEN, planartNormalisieren, planartKopf, planartHoehe_mm, planSchluessel, planartAusLayer, planartInLayer } from "@core/lib/plan/planart.js";
import { plankopfZeilen } from "@pdf/lib/plankopf.js";

const MM = 72 / 25.4;
const model = createBuildingModel({ footprintM: null, storeys: 1, storeyHeight: 3 });
const wand = (status) => ({ a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, level: 0, thickness: 0.24, status });

test("Abbruchlinie: Kreuze gleichmäßig auf dem Umriss, je Kreuz zwei Striche um 45° gedreht", () => {
  const quadrat = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }];
  const k = abbruchKreuze(quadrat, { abstand: 2, groesse: 0.2 });
  assert.equal(k.length, 16, "16 m Umfang / 2 m = 8 Kreuze à 2 Striche");
  // the first cross sits at 1 m on the first edge, both arms 0.2 m long and crossing at that point
  const [a, b] = k;
  const mitte = (s) => ({ x: (s[0].x + s[1].x) / 2, z: (s[0].z + s[1].z) / 2 });
  assert.ok(Math.abs(mitte(a).x - 1) < 1e-9 && Math.abs(mitte(a).z) < 1e-9);
  assert.ok(Math.abs(mitte(b).x - 1) < 1e-9);
  for (const s of [a, b]) assert.ok(Math.abs(Math.hypot(s[1].x - s[0].x, s[1].z - s[0].z) - 0.2) < 1e-9);
  // 45° against the edge: |dx| == |dz|
  assert.ok(Math.abs(Math.abs(a[1].x - a[0].x) - Math.abs(a[1].z - a[0].z)) < 1e-9);
  assert.equal(abbruchKreuze([{ x: 0, z: 0 }, { x: 0.1, z: 0 }], { abstand: 5, groesse: 0.1, geschlossen: false }).length, 2, "kurz = ein Kreuz");
  assert.deepEqual(abbruchKreuze([{ x: 0, z: 0 }], { abstand: 1, groesse: 1 }), []);
  assert.deepEqual(abbruchKreuze(quadrat, { abstand: 0, groesse: 1 }), []);
  assert.ok(istAbbruch("abbruch") && !istAbbruch("neubau") && !istAbbruch(null));
});

test("Abbruchlinie im Maßstab: 8 mm Teilung und 1,6 mm Kreuz auf dem Papier", () => {
  const strich = [{ x: 0, z: 0 }, { x: 8, z: 0 }];
  const k100 = abbruchKreuzeImMassstab(strich, 100, { geschlossen: false });
  assert.equal(k100.length / 2, Math.round(8 / (ABBRUCH_KREUZ_MM.abstand_mm * 0.1)));
  const s = k100[0];
  assert.ok(Math.abs(Math.hypot(s[1].x - s[0].x, s[1].z - s[0].z) - ABBRUCH_KREUZ_MM.groesse_mm * 0.1) < 1e-9, "1,6 mm × 100 = 0,16 m");
  assert.equal(abbruchKreuzeImMassstab(strich, 50, { geschlossen: false }).length, 2 * k100.length, "1:50 halbe Teilung");
});

test("Plangrafik: Abbruch trägt Kreuze auf Ebene „abbruch“, Neubau und Plan ohne Brille nicht", () => {
  const brille = brilleVon("bauantrag");
  const mit = planGrafik({ model, level: 0, customWalls: [wand("abbruch")], brille });
  const kreuze = mit.elemente.filter((e) => e.ebene === "abbruch");
  assert.ok(kreuze.length >= 2 && kreuze.length % 2 === 0);
  assert.ok(kreuze.every((e) => e.art === "poly" && e.offen && e.pts.length === 2 && !e.fill));
  assert.equal(planGrafik({ model, level: 0, customWalls: [wand("neubau")], brille }).elemente.filter((e) => e.ebene === "abbruch").length, 0);
  assert.equal(planGrafik({ model, level: 0, customWalls: [wand("abbruch")] }).elemente.filter((e) => e.ebene === "abbruch").length, 0, "ohne Brille kein Status");
  // the section: hull walls marked Abbruch carry the crosses too
  const s = schnittGrafik({ model, storeyHeight: 3, brille, huelleStatus: "abbruch" });
  assert.ok(s.elemente.some((e) => e.ebene === "abbruch"));
  assert.equal(schnittGrafik({ model, storeyHeight: 3, brille, huelleStatus: "bestand" }).elemente.filter((e) => e.ebene === "abbruch").length, 0);
});

test("DXF: Kreuze als LINE auf A_ABBRUCH (Rücklese), Planart als Text auf A_PLANKOPF", () => {
  const g = planGrafik({ model, level: 0, customWalls: [wand("abbruch")], brille: brilleVon("bauantrag") });
  const kopf = planartKopf({ planart: "eingabe", felder: { bauherr: "Bauherr Platzhalter" } });
  const daten = grundrissDxfDaten(g, { massstab: 100, projekt: "Testprojekt", modellstand: null, planart: kopf });
  const { text } = dxfDatei(daten);
  const { paare } = dxfPaare(text);
  let linienAbbruch = 0;
  for (let i = 0; i < paare.length; i += 1) if (paare[i].code === 0 && paare[i].wert === "LINE" && paare.slice(i + 1, i + 6).some((p) => p.code === 8 && p.wert === "A_ABBRUCH")) linienAbbruch += 1;
  assert.equal(linienAbbruch, g.elemente.filter((e) => e.ebene === "abbruch").length);
  const texte = daten.elemente.filter((e) => e.art === "text" && e.ebene === "A_PLANKOPF").map((e) => e.text);
  assert.ok(texte.some((t) => t.startsWith("Eingabeplanung")));
  assert.ok(texte.includes("Bauherr: Bauherr Platzhalter"));
  assert.ok(texte.some((t) => t.startsWith("Entwurfsverfasser (Datum, Unterschrift)")));
  assert.ok(daten.kommentar.some((k) => k.startsWith("Planart: Eingabeplanung")));
  // without a plan type: no such lines, no comment
  const ohne = grundrissDxfDaten(g, { massstab: 100, modellstand: null });
  assert.ok(!ohne.kommentar.some((k) => k.startsWith("Planart")));
  assert.ok(!ohne.elemente.some((e) => e.art === "text" && String(e.text).startsWith("Eingabeplanung")));
});

test("Planart: Register, Normalisieren, Plankopf je Art, Fachpläne", () => {
  assert.deepEqual([...PLANART_SCHLUESSEL], ["entwurf", "eingabe", "genehmigung", "werkplanung", "bestand"]);
  const n = planartNormalisieren({ planart: "quatsch", fachrichtung: "xy", felder: { bauherr: "  B  ", fremd: "x", index: "" } });
  assert.deepEqual(n, { planart: "entwurf", fachrichtung: "architektur", felder: { bauherr: "B" } });
  const e = planartKopf({ planart: "eingabe", felder: { entwurfsverfasser: "Verfasser Platzhalter" } });
  assert.equal(e.titel, "Eingabeplanung");
  assert.equal(e.lph, "4");
  assert.equal(e.unterschriften.length, 2);
  assert.equal(e.zeilen.find((z) => z.key === "entwurfsverfasser")?.wert, "Verfasser Platzhalter");
  assert.equal(e.zeilen.find((z) => z.key === "bauherr")?.wert, "", "leere Felder bleiben stehen");
  const g = planartKopf({ planart: "genehmigung" });
  assert.ok(g.stempel && g.unterschriften.length === 0);
  const bs = planartKopf({ planart: "eingabe", fachrichtung: "brandschutz", felder: { lph: "4b" } });
  assert.equal(bs.titel, `${FACHRICHTUNGEN.brandschutz.label} · ${PLANARTEN.eingabe.titel}`);
  assert.equal(bs.kuerzel, "BS");
  assert.equal(bs.lph, "4b");
  assert.equal(bs.unterschriften.length, 3, "Fachplaner unterschreibt mit");
  assert.ok(bs.zeilen.some((z) => z.key === "fachplaner"));
  assert.equal(planartHoehe_mm(null), 0);
  assert.equal(planartHoehe_mm(e), 9 + 2 * 5 + 16);
  assert.equal(planartHoehe_mm(g), 9 + 2 * 5 + 30);
  assert.equal(planartHoehe_mm(planartKopf({ planart: "bestand" })), 9 + 5 + 2 * 5);
});

test("Planart je Plan: Schlüssel und Ablage im ansicht_layer (additiv, andere Felder bleiben)", () => {
  assert.equal(planSchluessel({ art: "grundriss", level: -1 }), "grundriss:-1");
  assert.equal(planSchluessel({ art: "schnitt", achse: "z" }), "schnitt:B-B");
  assert.equal(planSchluessel({ art: "ansicht", richtung: "nord" }), "ansicht:nord");
  assert.equal(planSchluessel({ art: "plansatz" }), "plansatz");
  const alt = { ausschnitte: [{ id: "a" }], plan_drehung: 90 };
  assert.equal(planartAusLayer(alt, "grundriss:0"), null);
  const neu = planartInLayer(alt, "grundriss:0", { planart: "werkplanung", felder: { index: "B" } });
  assert.deepEqual(neu.ausschnitte, alt.ausschnitte);
  assert.equal(neu.plan_drehung, 90);
  assert.deepEqual(planartAusLayer(neu, "grundriss:0"), { planart: "werkplanung", fachrichtung: "architektur", felder: { index: "B" } });
  const zwei = planartInLayer(neu, "schnitt:A-A", { planart: "bestand" });
  assert.equal(planartAusLayer(zwei, "grundriss:0")?.planart, "werkplanung", "der andere Plan behält seine Art");
  assert.equal(planartAusLayer(null, "x"), null);
});

test("Vektor-PDF: Planart-Block vergrößert den Kopfbereich, Blatt bleibt DIN; ohne Planart byte-gleich", async (t) => {
  // pdf-lib stamps the creation and modification date of a document with `new Date()` (one reading per document). Two documents made
  // across a second boundary differ in these dates and, packed, by 1 to 3 bytes: the length comparison below went red about once in
  // 200 runs (diagnosis 23.12.2026, reproduced on macOS and Windows). The clock stands still for this test, so the comparison can be
  // the strict one — every byte, not only the length.
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T12:00:00Z") });
  const bbox = { x0: 0, z0: 0, x1: 20, z1: 19 };
  assert.equal(blattLayout(bbox, 100).format, "A3");
  assert.equal(blattLayout(bbox, 100, planartHoehe_mm(planartKopf({ planart: "genehmigung" }))).format, "A2", "Stempelfeld braucht Höhe");
  const g = planGrafik({ model, level: 0, customWalls: [wand("abbruch")], brille: brilleVon("bauantrag") });
  const kopf = { massstab: 100, projekt: "Testprojekt", planinhalt: "Grundriss EG", datum: "01.12.2026" };
  const a = await vektorPlanPdf(g, kopf);
  const b = await vektorPlanPdf(g, { ...kopf, planart: null });
  assert.deepEqual(Array.from(a.bytes.slice(0, 200)), Array.from(b.bytes.slice(0, 200)));
  assert.equal(a.bytes.length, b.bytes.length, "planart null = ohne Planart");
  assert.deepEqual(a.bytes, b.bytes, "planart null = ohne Planart, Byte für Byte");
  const mit = await vektorPlanPdf(g, { ...kopf, planart: planartKopf({ planart: "eingabe", felder: { bauherr: "Bauherr Platzhalter" } }) });
  assert.ok(mit.bytes.length > a.bytes.length);
  const doc = await PDFDocument.load(mit.bytes);
  const p = doc.getPage(0);
  assert.equal(Math.round(p.getWidth() / MM), 420);
  // plan set: every sheet carries the block, still one page per sheet
  const satz = await plansatzPdf([{ grafik: g, planinhalt: "Grundriss EG", massstab: 100 }, { grafik: g, planinhalt: "Grundriss OG", massstab: 100 }],
    { projekt: "Testprojekt", planart: planartKopf({ planart: "werkplanung" }) });
  assert.equal((await PDFDocument.load(satz.bytes)).getPageCount(), 2);
});

test("Plankopf (90-01) folgt der Planart: Zeile Planart, LPH-Vorgabe, Zusatzfelder, Unterschriften nicht im neutralen Modus", () => {
  const ohne = plankopfZeilen({ projekt: { name: "Testprojekt" } });
  assert.ok(!ohne.some((z) => z.key === "planart"));
  const kopf = planartKopf({ planart: "eingabe", felder: { entwurfsverfasser: "Verfasser Platzhalter" } });
  const mit = plankopfZeilen({ projekt: { name: "Testprojekt" }, planart: kopf });
  const i = mit.findIndex((z) => z.key === "planinhalt");
  assert.equal(mit[i + 1].key, "planart");
  assert.equal(mit[i + 1].wert, "Eingabeplanung");
  assert.equal(mit.find((z) => z.key === "lph")?.wert, "4");
  assert.equal(mit.find((z) => z.key === "entwurfsverfasser")?.wert, "Verfasser Platzhalter");
  assert.equal(mit.filter((z) => z.key.startsWith("unterschrift")).length, 2);
  assert.equal(mit.filter((z) => z.key === "bauherr").length, 1, "kein Feld doppelt");
  const neutral = plankopfZeilen({ projekt: { name: "Testprojekt" }, planart: kopf, neutral: true });
  assert.equal(neutral.filter((z) => z.key.startsWith("unterschrift")).length, 0);
  assert.equal(plankopfZeilen({ eingaben: { lph: "5" }, planart: kopf }).find((z) => z.key === "lph")?.wert, "5", "Eingabe gewinnt");
});
