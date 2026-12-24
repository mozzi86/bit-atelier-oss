// Headless proof of the page "Pläne" (23.12.2026) on the neutral test house "Review EFH 108" (fixtures/efh108.js: KG/EG/DG → 11 sheets):
//  - plan wish: every link opens exactly the wished sheet in the preview of the BIM studio, the parameters leave the URL, a reload
//    opens nothing; a link to a storey that is gone says so and opens nothing;
//  - page: menu position, the sheets, the package with PDF, DXF and IFC read back, IFC only with a second click, a filed PDF in
//    "PDF & Ablage", and the empty state of a project without a model.
// Own project, reset before each test; files go to the test's own output folder only.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { ausgabeUeberVorschau } from "./fixtures/planVorschau.js";
import { hausFeldOeffnen } from "./fixtures/studioLeiste.js";
import { EFH_PROJEKT, EFH_SOLL, efhKomplexSetzen, efhZuruecksetzen } from "./fixtures/efh108.js";

const API = "/api/entities";
const PROJEKT = `projekt=${encodeURIComponent(EFH_PROJEKT)}`;

/** Collects console errors / warnings and page errors; `leer()` asserts that none came. @param {import("@playwright/test").Page} page */
function konsole(page) {
  /** @type {string[]} */
  const w = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) w.push(m.text()); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) w.push(`pageerror ${e}`); });
  return { leer: () => expect(w, w.join("\n")).toEqual([]) };
}

/** Waits until the preview dialog has built its sheet. @param {import("@playwright/test").Page} page */
async function vorschauBereit(page) {
  const dialog = page.getByTestId("plan-vorschau");
  await expect(dialog).toBeVisible({ timeout: 90000 });
  await expect(dialog.getByTestId("plan-vorschau-info")).toHaveAttribute("data-format", /^A\d/, { timeout: 120000 });
  await expect(dialog.getByTestId("plan-vorschau-ausgeben")).toBeEnabled({ timeout: 120000 });
  return dialog;
}

/** The drawn sheet as a data URL; waits until pdf.js has painted the page (canvas at full width, not blank). @param {import("@playwright/test").Page} page */
async function blattBild(page) {
  const blatt = page.getByTestId("plan-vorschau-blatt");
  await expect.poll(() => blatt.evaluate((/** @type {any} */ c) => {
    if (c.width !== 900) return 0;
    // read from a copy: repeated reads of the shown canvas make Chrome warn in the console
    const kopie = document.createElement("canvas");
    kopie.width = c.width; kopie.height = c.height;
    const ctx = /** @type {CanvasRenderingContext2D} */ (kopie.getContext("2d", { willReadFrequently: true }));
    ctx.drawImage(c, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let dunkel = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 128) dunkel += 1;
    return dunkel;
  }), { timeout: 60000 }).toBeGreaterThan(500);
  await page.waitForTimeout(1500); // a rebuild after late data (furniture, terrain) starts within the dialog's debounce
  return blatt.evaluate((/** @type {any} */ c) => c.toDataURL());
}

test.describe("Pläne", () => {
  test.setTimeout(300000);
  test.beforeEach(async ({ page, request }) => {
    await efhZuruecksetzen(request);
    await page.setViewportSize({ width: 1400, height: 1000 });
    await nurLocalhost(page);
  });

  test("Leistungsphasen: automatische Zuordnung, Auswahl je Projekt, neu laden", async ({ page, request }, testInfo) => {
    test.setTimeout(120000);
    const anlegen = async (name) => (await request.post(`${API}/Project`, { data: { name, status: "planning" } })).json();
    const a = await anlegen("Prüfmodell Phasen A"), b = await anlegen("Prüfmodell Phasen B");
    const ids = [];
    try {
      for (const [i, titel] of ["Bestandsplan", "Variante A", "Grundriss EG", "Bauantrag", "Detail Sockel", "Ausschreibungsplan", "Vergabeunterlagen", "Revisionsplan", "Bestandsdokumentation", "Blatt X", "Schnitt B"].entries()) {
        const plan = await (await request.post(`${API}/Plan`, {data: { project_id:a.id, titel, nr:String(i+1), gewerk:"AR", projekt_kurz:"TEST", lph:i===10 ? "5" : "" }})).json();
        ids.push(plan.id);
      }
      await page.goto(`/Plaene?projekt=${a.id}`);
      for (const [i,id] of ids.entries()) {
        await expect(page.getByTestId(`lph-gruppe-${i===10 ? 5 : (i+1)%10}`).locator(`[data-schluessel="plan:${id}"]`)).toBeVisible({timeout:15000});
      }
      await page.getByRole("button",{name:"Nur LPH 1–3"}).click();
      const schalter = page.getByTestId("lph-schalter-5");
      await expect(schalter).toHaveAttribute("aria-pressed","false");
      await expect(schalter).toBeEnabled();
      await page.reload();
      await expect(schalter).toHaveAttribute("aria-pressed","false");
      await expect(page.getByTestId("lph-gruppe-3")).toBeVisible();
      await expect(page.getByTestId("lph-gruppe-5")).toHaveCount(0);
      await schalter.click();
      await expect(page.getByTestId("lph-gruppe-5").getByTestId("plan-zeile")).toHaveCount(2);
      await page.goto(`/Plaene?projekt=${b.id}`);
      await expect(page.getByTestId("lph-gruppe-9")).toBeVisible();
      await expect(page.getByTestId("plan-zeile")).toHaveCount(0);
      await page.goto(`/Plaene?${PROJEKT}`);
      await expect(page.getByTestId("lph-gruppe-3").getByTestId("plan-zeile")).toHaveCount(11);
      await page.screenshot({path:testInfo.outputPath("leistungsphasen.png"),fullPage:true});
    } finally {
      for (const id of ids) await request.delete(`${API}/Plan/${id}`);
      for (const p of [a,b]) await request.delete(`${API}/Project/${p.id}`);
    }
  });

  test("Planwunsch: jeder Link öffnet genau sein Blatt, danach sind die Parameter weg", async ({ page }) => {
    const k = konsole(page);
    for (const [suche, titel, seite] of /** @type {Array<[string, string, string|null]>} */ ([
      ["plan=grundriss&geschoss=1&format=pdf", "Grundriss DG", null],
      ["plan=grundriss&geschoss=-1&format=dxf", "Grundriss KG", null],
      ["plan=schnitt&achse=a&format=pdf", "Schnitt A-A", null],
      ["plan=schnitt&achse=b&format=pdf", "Schnitt B-B", null],
      ["plan=ansicht&richtung=nord&format=pdf", "Ansicht Nord", null],
      ["plan=plansatz&blatt=iso&format=pdf", "Plansatz", "10/11"],
      ["plan=plansatz&blatt=expose&format=pdf", "Plansatz", "11/11"],
    ])) {
      await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&${suche}`);
      const dialog = await vorschauBereit(page);
      await expect(dialog).toContainText(`Planvorschau · ${titel}`);
      if (seite) await expect(dialog.getByTestId("plan-vorschau-info")).toContainText(seite);
      expect(page.url(), suche).not.toMatch(/plan=|format=|geschoss=|achse=|richtung=|blatt=/);
      expect(page.url()).toContain("tab=bim");
    }
    await page.reload();
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await expect(page.getByLabel("Geschosse", { exact: true })).toHaveValue("2", { timeout: 30000 });
    await expect(page.getByTestId("plan-vorschau")).toHaveCount(0);

    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&plan=grundriss&geschoss=7&format=pdf`);
    await expect(page.getByText("Dieses Geschoss gibt es im Modell nicht mehr.")).toBeVisible({ timeout: 90000 });
    await expect(page.getByTestId("plan-vorschau")).toHaveCount(0);
    k.leer();
  });

  test("Paket „Alle Formate“: ZIP mit Plansatz-PDF, DXF und IFC; „Modell als IFC“ erst mit eigenem Klick", async ({ page, request }, testInfo) => {
    const k = konsole(page);
    await efhZuruecksetzen(request, { ansicht_layer: { ausschnitte: [{ id: "v1", name: "EG Bad", type: "grundriss", level: 0 }, { id: "v2", name: "Schnitt Treppe", type: "schnitt" }] } });
    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&plan=paket&format=zip`);
    const dialog = await vorschauBereit(page);
    await expect(dialog.getByTestId("plan-vorschau-ausgeben")).toHaveText("Paket ausgeben");
    await expect(dialog.getByTestId("plan-vorschau-info")).toHaveAttribute("data-seiten", "11");
    await blattBild(page);
    await page.screenshot({ path: testInfo.outputPath("paket.png") });
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), dialog.getByTestId("plan-vorschau-ausgeben").click()]);
    expect(d.suggestedFilename()).toMatch(/^Review_EFH_108_Plaene_\d{4}-\d\d-\d\d\.zip$/);
    const datei = testInfo.outputPath("paket.zip");
    await d.saveAs(datei);
    const z = unzipSync(new Uint8Array(fs.readFileSync(datei)));
    expect(Object.keys(z).sort()).toEqual(["DXF/01_Grundriss_KG.dxf", "DXF/02_Grundriss_EG.dxf", "DXF/03_Grundriss_DG.dxf", "DXF/04_Schnitt_A-A.dxf", "DXF/05_Schnitt_B-B.dxf",
      "IFC/Review_EFH_108.ifc", "LIESMICH.txt", "PDF/Review_EFH_108_Plansatz_1-50.pdf"]);
    expect((await PDFDocument.load(z["PDF/Review_EFH_108_Plansatz_1-50.pdf"], { updateMetadata: false })).getPageCount()).toBe(11);
    expect(strFromU8(z["IFC/Review_EFH_108.ifc"].slice(0, 12))).toBe("ISO-10303-21");
    const liesmich = strFromU8(z["LIESMICH.txt"]);
    for (const s of ["Ansicht Süd, DXF", "Isometrie, DXF", "Exposé, DXF", "DWG: eigener DWG-Schreiber in Vorbereitung", "Ausschnitt „EG Bad“, PDF und DXF", "Ausschnitt „Schnitt Treppe“, PDF"]) expect(liesmich).toContain(s);
    await expect(page.getByText(/Paket erstellt: Plansatz-PDF mit 11 Blättern, 5 DXF\. IFC enthalten\./)).toBeVisible();

    // the same floor plan asked for on its own is the same drawing: openings, dimension chains, scale
    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&plan=grundriss&geschoss=0&format=dxf`);
    const einzeln = await vorschauBereit(page);
    const [x] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), einzeln.getByTestId("plan-vorschau-ausgeben").click()]);
    const dxf = fs.readFileSync(await x.path(), "latin1");
    const zahl = (/** @type {string} */ text, /** @type {string} */ ebene) => text.split(/\r?\n/).filter((z) => z === ebene).length;
    const imPaket = strFromU8(z["DXF/02_Grundriss_EG.dxf"], true);
    for (const ebene of ["A_OEFFNUNG", "A_BEMASSUNG", "A_WAND", "A_WAND_POCHE"]) {
      expect(zahl(dxf, ebene), ebene).toBeGreaterThan(5);
      expect(zahl(dxf, ebene), ebene).toBe(zahl(imPaket, ebene));
    }
    // the studio's own button stays as it was (107-12): no opening symbols without a saved view
    const [y] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), ausgabeUeberVorschau(page, page.getByTestId("bim-plan-dxf"))]);
    const studio = fs.readFileSync(await y.path(), "latin1");
    expect([zahl(studio, "A_OEFFNUNG"), zahl(studio, "A_BEMASSUNG")]).toEqual([0, 0]);

    // the IFC link only offers the export
    let downloads = 0;
    page.on("download", () => { downloads += 1; });
    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&plan=modell&format=ifc`);
    const knopf = page.getByRole("button", { name: "IFC herunterladen" });
    await expect(knopf).toBeVisible({ timeout: 90000 });
    expect(page.url()).not.toContain("plan=");
    // the two picture buttons of the 3D bar carry different symbols (23.12.2026: both were cameras)
    const symbole = await Promise.all(["leiste-bild", "leiste-bilder"].map((id) => page.getByTestId(id).locator("svg").first().innerHTML()));
    expect(symbole[0]).not.toBe(symbole[1]);
    await page.screenshot({ path: testInfo.outputPath("ifc.png") });
    expect(downloads).toBe(0);
    const [ifc] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), knopf.click()]);
    expect(ifc.suggestedFilename()).toBe("Review_EFH_108.ifc");
    k.leer();
    await efhZuruecksetzen(request, { ansicht_layer: null });
  });

  test("Seite: Eintrag unter dem Komplex-Designer, 11 Blätter, Vorschau eines Grundrisses, PDF und DXF", async ({ page }, testInfo) => {
    const k = konsole(page);
    await page.goto(`/Plaene?${PROJEKT}`);
    await expect(page.getByRole("heading", { level: 1, name: "Pläne" })).toBeVisible({ timeout: 60000 });
    const menue = await page.locator('a[href="/ComplexDesigner"], a[href="/Plaene"], a[href="/SketchStudio"]').evaluateAll((l) => l.map((a) => a.getAttribute("href")));
    expect(menue.slice(0, 3)).toEqual(["/ComplexDesigner", "/Plaene", "/SketchStudio"]);
    await page.getByTestId("nach-quelle").click();
    const modell = page.getByTestId("plaene-gruppe-modell");
    await expect(modell.getByTestId("plan-zeile")).toHaveCount(11, { timeout: 30000 });
    await expect(page.getByTestId("plaene-gruppe-ausschnitte")).toHaveCount(0);
    await expect(page.getByTestId("plaene-dwg")).toBeDisabled();
    await expect(page.getByText("eigener DWG-Schreiber in Vorbereitung")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("seite.png"), fullPage: true });

    const eg = modell.locator('[data-schluessel="grundriss:0"]');
    for (const [knopf, endung] of [["plan-pdf", /Grundriss_EG_1-\d+\.pdf$/], ["plan-dxf", /Grundriss_EG\.dxf$/]]) {
      await eg.getByTestId(String(knopf)).click();
      const dialog = await vorschauBereit(page);
      await expect(dialog).toContainText("Planvorschau · Grundriss EG");
      await blattBild(page);
      await page.screenshot({ path: testInfo.outputPath(`${knopf}.png`) });
      const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), dialog.getByTestId("plan-vorschau-ausgeben").click()]);
      expect(d.suggestedFilename()).toMatch(/** @type {RegExp} */ (endung));
      await expect(page.getByTestId("plan-vorschau")).toHaveCount(0);
      await page.locator('a[href="/Plaene"]').first().click();
      await page.getByTestId("nach-quelle").click();
      await expect(modell.getByTestId("plan-zeile")).toHaveCount(11, { timeout: 30000 });
    }
    // the exposé only exists as a page of the plan set
    await modell.locator('[data-schluessel="expose"]').getByTestId("plan-pdf").click();
    await expect((await vorschauBereit(page)).getByTestId("plan-vorschau-info")).toContainText("11/11");
    k.leer();
  });

  test("Planliste: Status am Modellblatt, abgelegtes PDF in „PDF & Ablage“", async ({ page, request }) => {
    const k = konsole(page);
    const { projekt } = await efhZuruecksetzen(request);
    const pdf = await PDFDocument.create(); // a complete file (with xref), so pdf.js has nothing to repair
    pdf.addPage([420, 297]);
    const daten = `data:application/pdf;base64,${await pdf.saveAsBase64()}`;
    const dok = await (await request.post(`${API}/Document`, { data: { project_id: projekt.id, name: "e2e-plaene.pdf", type: "Plan-PDF", data: daten, uploaded_date: new Date().toISOString() } })).json();
    const plan = await (await request.post(`${API}/Plan`, { data: { project_id: projekt.id, projekt_kurz: "E2E", lph: "5", gewerk: "AR", nr: "901", titel: "Grundriss Erdgeschoss", status: "geprueft", index: "A", datei_ref: dok.id } })).json();
    const leer = await (await request.post(`${API}/Plan`, { data: { project_id: projekt.id, projekt_kurz: "E2E", lph: "5", gewerk: "AR", nr: "902", titel: "Detail Sockel", status: "in_arbeit", index: "", datei_ref: null } })).json();
    try {
      await page.goto(`/Plaene?${PROJEKT}`);
      const eg = page.locator('[data-schluessel="grundriss:0"]');
      // the filed file carries no model state: the sheet drawn from today's model does not claim its status and index
      await expect(eg).toContainText("kein Modellstand", { timeout: 60000 });
      await expect(eg).toContainText("aus dem Modell");
      await expect(eg).toContainText("E2E-LP5-AR-901");
      await expect(eg).not.toContainText("Geprüft");
      const zeile = page.locator(`[data-schluessel="plan:${plan.id}"]`);
      await expect(zeile).toContainText("kein Modellstand");
      await expect(page.locator(`[data-schluessel="plan:${leer.id}"]`)).toContainText("noch kein PDF abgelegt");
      const [fenster] = await Promise.all([page.waitForEvent("popup"), zeile.getByTestId("plan-datei").click()]);
      await expect(fenster.locator("iframe, embed, object").first()).toBeAttached({ timeout: 30000 });
      await fenster.close();
      await zeile.getByTestId("plan-ablage").click();
      await expect(page.getByRole("heading", { level: 1, name: "PDF & Ablage" })).toBeVisible({ timeout: 60000 });
      await expect(page.getByRole("tab", { name: "PDF-Studio" })).toHaveAttribute("data-state", "active", { timeout: 30000 });
      await expect(page.getByText("e2e-plaene.pdf").first()).toBeVisible({ timeout: 30000 });
      expect(page.url()).not.toContain("dokument=");
      await page.goto("/BitAegis?dokument=gibt-es-nicht");
      await expect(page.getByText("Dieses Dokument liegt nicht in diesem Projekt oder ist für Ihre Rolle nicht sichtbar.")).toBeVisible({ timeout: 30000 });
      k.leer();

      // filed from another model state: said at the sheet as well as in the plan list
      await request.put(`${API}/Plan/${plan.id}`, { data: { status: "freigegeben", modellstand: { v: 1, ermittelt: true, kennung: "0123456789abcdef", projekt: "", ungeprueft: 0 } } });
      await page.goto(`/Plaene?${PROJEKT}`);
      await expect(eg).toContainText("Modell seit der Ablage geändert", { timeout: 60000 });
      await expect(eg).toContainText("veraltet");
      await expect(eg).not.toContainText("Freigegeben");
      await expect(zeile).toContainText("Freigegeben");
      await expect(zeile).toContainText("veraltet");
    } finally {
      for (const p of [plan, leer]) await request.delete(`${API}/Plan/${p.id}`);
      await request.delete(`${API}/Document/${dok.id}`);
    }
  });

  test("Projekt ohne Modell: Hinweis statt Blätter, Ausgabe gesperrt; ein Ladefehler heißt nicht „leer“", async ({ page, request }, testInfo) => {
    const k = konsole(page);
    const p = await (await request.post(`${API}/Project`, { data: { name: "Pruefmodell A", status: "planning" } })).json();
    try {
      await page.goto(`/Plaene?projekt=${encodeURIComponent("Pruefmodell A")}`);
      await expect(page.getByTestId("plaene-leer")).toBeVisible({ timeout: 60000 });
      for (const id of ["plaene-paket", "plaene-plansatz", "plaene-ifc"]) await expect(page.getByTestId(id)).toBeDisabled();
      await expect(page.getByTestId("plan-zeile")).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath("leer.png"), fullPage: true });
      k.leer();

      let kaputt = true;
      await page.route(/\/api\/entities\/Plan\?/, (r) => (kaputt ? r.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : r.continue()));
      await page.reload();
      await expect(page.getByTestId("plaene-fehler")).toHaveCount(1, { timeout: 60000 });
      await expect(page.getByTestId("plaene-gruppe-planliste")).not.toContainText("Noch keine Pläne in diesem Projekt.");
      kaputt = false;
      await page.getByRole("button", { name: "Erneut laden" }).click();
      await expect(page.getByTestId("plaene-gruppe-planliste")).toContainText("Noch keine Pläne in diesem Projekt.", { timeout: 30000 });
    } finally { await request.delete(`${API}/Project/${p.id}`); }
  });

  test("Vorschau per Link zeigt auch spät geladene Möbel (wie mit sofort geladenen Daten)", async ({ page, request }, testInfo) => {
    const { projekt } = await efhZuruecksetzen(request, { customZones: [{ _idx: 1, level: 0, name: "Wohnen", type: "Wohnen", points: [{ x: 0, z: 1 }, { x: 5, z: 1 }, { x: 5, z: 4.5 }, { x: 0, z: 4.5 }] }] });
    await efhKomplexSetzen(request, projekt.id, { moeblierung: { "id:1": [{ id: "m1", typ: "sofa_3", x: 2.5, y: 2.5, rot: 0 }] } });
    // the furniture answers after the model: the state the studio is in right after it opened
    await page.route(/\/api\/entities\/BuildingComplex\?/, async (r) => { await new Promise((ok) => { setTimeout(ok, 2500); }); await r.continue(); });
    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&plan=grundriss&geschoss=0&format=pdf`);
    const dialog = await vorschauBereit(page);
    await page.waitForTimeout(3000);
    const perLink = await blattBild(page);
    await page.screenshot({ path: testInfo.outputPath("moebel.png") });
    // the same link with the furniture there from the start (the studio's own button draws the sheet without dimension chains, 107-12)
    await page.unroute(/\/api\/entities\/BuildingComplex\?/);
    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim&plan=grundriss&geschoss=0&format=pdf`);
    await vorschauBereit(page);
    const erneut = await blattBild(page);
    // the furniture really is on the sheet (else the comparison would prove nothing)
    await dialog.getByTestId("plan-vorschau-ebene-moebel").uncheck();
    await dialog.getByTestId("plan-vorschau-ebene-bewegung").uncheck();
    await page.waitForTimeout(1500);
    expect(await blattBild(page) !== erneut, "ohne Möbel ein anderes Blatt").toBe(true);
    expect(erneut === perLink, "per Link dasselbe Blatt").toBe(true);
    await efhZuruecksetzen(request);
  });

  test("offener Entwurf mit einem Geschoss mehr: die Seite sagt es, „Exposé“ öffnet trotzdem das Exposé", async ({ page, request }, testInfo) => {
    const k = konsole(page);
    await page.goto(`/ComplexDesigner?${PROJEKT}&tab=bim`);
    const geschosse = page.getByLabel("Geschosse", { exact: true });
    await expect(page.getByTestId("bim-speicher")).toHaveAttribute("data-bereit", "1", { timeout: 90000 });
    await expect(geschosse).toHaveValue("2", { timeout: 30000 });
    await hausFeldOeffnen(page);
    await geschosse.selectOption("3");
    await expect(page.getByTestId("entwurf-status")).toHaveAttribute("data-sauber", "0", { timeout: 15000 });
    await page.locator('a[href="/Plaene"]').first().click();
    await page.getByRole("button", { name: "Als Entwurf behalten" }).click();
    await expect(page.getByTestId("plaene-entwurf")).toBeVisible({ timeout: 30000 });
    await page.getByTestId("nach-quelle").click();
    const modell = page.getByTestId("plaene-gruppe-modell");
    await expect(modell.getByTestId("plan-zeile")).toHaveCount(11);
    await expect(modell.locator('[data-schluessel="grundriss:0"]')).toContainText("ungespeicherter Entwurf");
    await page.screenshot({ path: testInfo.outputPath("entwurf.png"), fullPage: true });
    for (const [schluessel, seite] of [["expose", "12/12"], ["iso", "11/12"]]) {
      await modell.locator(`[data-schluessel="${schluessel}"]`).getByTestId("plan-pdf").click();
      const dialog = await vorschauBereit(page);
      await expect(dialog.getByTestId("plan-vorschau-info")).toContainText(seite);
      await blattBild(page);
      await page.screenshot({ path: testInfo.outputPath(`entwurf-${schluessel}.png`) });
      await dialog.getByTestId("plan-vorschau-abbrechen").click();
      await page.locator('a[href="/Plaene"]').first().click();
      await page.getByRole("button", { name: "Als Entwurf behalten" }).click();
      await page.getByTestId("nach-quelle").click();
      await expect(modell.getByTestId("plan-zeile")).toHaveCount(11, { timeout: 30000 });
    }
    // after a reload the draft is only in the browser: still said
    await page.reload();
    await expect(page.getByTestId("plaene-entwurf")).toBeVisible({ timeout: 60000 });
    k.leer();
  });

  test("Projektwechsel, während ein Link wartet: das neue Projekt bleibt in der Adresse", async ({ page, request }) => {
    const { projekt } = await efhZuruecksetzen(request);
    const p = await (await request.post(`${API}/Project`, { data: { name: "Pruefmodell B", status: "planning" } })).json();
    const m = await (await request.post(`${API}/BimModel`, { data: { ...EFH_SOLL, project_id: p.id } })).json();
    try {
      await page.route(/\/api\/entities\/BimModel\?/, async (r) => { await new Promise((ok) => { setTimeout(ok, 5000); }); await r.continue(); });
      await page.goto(`/ComplexDesigner?projekt=${projekt.id}&tab=bim&plan=ansicht&richtung=sued&format=pdf`);
      await page.getByRole("combobox", { name: "Aktuelles Projekt" }).click();
      await page.getByRole("option", { name: "Pruefmodell B", exact: true }).click();
      await vorschauBereit(page);
      expect(page.url()).not.toContain("plan=");
      expect(new URL(page.url()).searchParams.get("projekt")).toBe(p.id);
      expect(new URL(page.url()).searchParams.get("tab")).toBe("bim");
    } finally {
      await request.delete(`${API}/BimModel/${m.id}`);
      await request.delete(`${API}/Project/${p.id}`);
    }
  });
});
