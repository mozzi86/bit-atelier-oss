// Headless proof 115-10 (D-115-42 plan preview + plan type, D-115-44 demolition line) on the neutral test house "Review EFH 108"
// (fixtures/efh108.js), with the first drawn wall of the ground floor marked "Abbruch":
//  - screen: the floor plan draws the crosses of the x — x — x line on that wall (data-abbruch-linie);
//  - "Aktuellen Plan als PDF" opens the preview first: the sheet as rendered (canvas, DIN format, one sheet), scale and plan type
//    chosen in the dialog; "PDF ausgeben" writes the PDF at that scale; the plan type is stored PER PLAN (ansicht_layer.plan_arten
//    "grundriss:0") and comes back when the dialog opens again;
//  - "Aktuellen Plan als DXF" goes through the same dialog, the DXF carries the crosses on A_ABBRUCH and the stored plan type as
//    title-block text;
//  - the plan set preview shows all sheets with page navigation; "Abbrechen" writes nothing.
// Console clean. Own record state: the wall status and the view layer are restored at the end. Placeholders only (NDA).
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { PDFDocument, PDFName, PDFDict } from "pdf-lib";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";
import { ausgabeUeberVorschau } from "./fixtures/planVorschau.js";

const API = "/api/entities";

test.describe("115-10 Planvorschau, Planart, Abbruchlinie", () => {
  test.setTimeout(300000);

  test("Vorschau vor PDF/DXF/Plansatz, Planart je Plan gespeichert, Abbruch mit x — x — x", async ({ page, request }, testInfo) => {
    const waende = EFH_SOLL.customWalls.map((w, i) => (i === 0 ? { ...w, status: "abbruch" } : w));
    const { modell: start } = await efhZuruecksetzen(request, { customWalls: waende, ansicht_layer: null });
    const ansichtVorher = null;
    try {
      await page.setViewportSize({ width: 1400, height: 1000 });
      await nurLocalhost(page);
      /** @type {string[]} */
      const warnungen = [];
      page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
      page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });

      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
      await page.getByRole("button", { name: "Ansicht Grundriss" }).click();

      // screen: the demolished wall carries the crosses
      const linie = page.locator("[data-bim-plan2d] [data-abbruch-linie]").first();
      await expect(linie).toBeAttached({ timeout: 30000 });
      expect(await linie.locator("line").count()).toBeGreaterThanOrEqual(2);

      await page.getByRole("button", { name: "Mappe ein-/ausblenden" }).click();

      // PDF: preview first, scale and plan type in the dialog
      await page.getByTestId("bim-plan-pdf").click();
      const dialog = page.getByTestId("plan-vorschau");
      await expect(dialog).toBeVisible({ timeout: 30000 });
      const info = dialog.getByTestId("plan-vorschau-info");
      await expect(info).toHaveAttribute("data-format", /^A\d$/, { timeout: 120000 });
      await expect(info).toHaveAttribute("data-seiten", "1");
      const breite = await dialog.getByTestId("plan-vorschau-blatt").evaluate((c) => /** @type {HTMLCanvasElement} */ (c).width);
      expect(breite).toBeGreaterThan(100);
      await dialog.getByTestId("plan-vorschau-planart").selectOption("eingabe");
      await expect(dialog.getByTestId("plan-vorschau-felder")).toContainText("Eingabeplanung");
      await expect(dialog.getByTestId("plan-vorschau-feld-entwurfsverfasser")).toBeVisible();
      // Neutral PNG fixtures only. No private seal or signature in the repository.
      for (const id of ["stempel", "signatur"]) {
        const schalter = dialog.getByTestId("freigabe-"+id);
        await expect(schalter).not.toBeChecked();
        await expect(schalter).toBeDisabled();
        await dialog.getByTestId("datei-"+id).setInputFiles("public/icons/icon-192.png");
        await expect(schalter).toBeEnabled();
        await expect(schalter).not.toBeChecked();
        await schalter.check();
      }
      await dialog.getByTestId("freigabe-stempel").uncheck();
      await expect(dialog.getByTestId("freigabe-signatur")).toBeChecked();
      await dialog.getByTestId("freigabe-stempel").check();
      await dialog.getByTestId("plan-vorschau-feld-bauherr").fill("Bauherr Platzhalter");
      await dialog.getByTestId("plan-vorschau-massstab").selectOption("50");
      await expect(info).toContainText("1:50", { timeout: 120000 });
      await expect(dialog.getByTestId("plan-vorschau-ausgeben")).toBeEnabled({ timeout: 120000 });
      const [d] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), dialog.getByTestId("plan-vorschau-ausgeben").click()]);
      expect(d.suggestedFilename()).toMatch(/_Grundriss_EG_1-50\.pdf$/);
      const pdfDatei = testInfo.outputPath("grundriss-eingabe.pdf");
      await d.saveAs(pdfDatei);
      const doc = await PDFDocument.load(fs.readFileSync(pdfDatei), { updateMetadata: false });
      expect(doc.getPageCount()).toBe(1);
      expect(doc.getPage(0).node.Resources()?.lookup(PDFName.of("XObject"),PDFDict).keys().length).toBeGreaterThanOrEqual(2);
      expect(String(doc.getTitle())).toMatch(/1:50/);
      await expect(dialog).toHaveCount(0);

      // stored per plan: in the record and in the dialog when it opens again
      await expect.poll(async () => {
        const m = (await (await request.get(`${API}/BimModel?project_id=${encodeURIComponent(start.project_id)}`)).json())[0];
        return m?.ansicht_layer?.plan_arten?.["grundriss:0"]?.planart ?? null;
      }, { timeout: 20000 }).toBe("eingabe");
      await page.getByTestId("bim-plan-pdf").click();
      await expect(dialog.getByTestId("plan-vorschau-planart")).toHaveValue("eingabe");
      for (const id of ["stempel","signatur"]) {
        await expect(dialog.getByTestId("freigabe-"+id)).not.toBeChecked();
        await expect(dialog.getByTestId("freigabe-"+id)).toBeDisabled();
      }
      await expect(dialog.getByTestId("plan-vorschau-feld-bauherr")).toHaveValue("Bauherr Platzhalter");
      await dialog.getByTestId("plan-vorschau-abbrechen").click();
      await expect(dialog).toHaveCount(0);

      // DXF through the same dialog: crosses on A_ABBRUCH, the stored plan type as text
      const [x] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), ausgabeUeberVorschau(page, page.getByTestId("bim-plan-dxf"))]);
      const dxf = fs.readFileSync(await x.path(), "latin1");
      expect(dxf).toContain("A_ABBRUCH");
      expect(dxf).toContain("Eingabeplanung");
      expect(dxf).toContain("Bauherr: Bauherr Platzhalter");

      // plan set: every sheet in the preview, page navigation, cancel writes nothing
      let downloads = 0;
      page.on("download", () => { downloads += 1; });
      await page.getByTestId("bim-plansatz-pdf").click();
      await expect(info).toHaveAttribute("data-seiten", "11", { timeout: 180000 });
      await dialog.getByTestId("plan-vorschau-weiter").click();
      await expect(info).toContainText("2/");
      await dialog.getByTestId("plan-vorschau-abbrechen").click();
      await expect(dialog).toHaveCount(0);
      expect(downloads).toBe(0);

      expect(warnungen, warnungen.join("\n")).toEqual([]);
    } finally {
      await efhZuruecksetzen(request, { ansicht_layer: ansichtVorher });
    }
  });
});
