// Headless proof 115-06 (W-1115-06) on the neutral test house "Review EFH 108" (fixtures/efh108.js, gable roof 45°, knee wall 1.00 m):
//  - a shed dormer gets its own front material from the catalogue (titanium zinc) in the dormer inspector;
//  - a hull wall (floor plan) carries the model-wide roof covering and window frame selects; the choices come from the one catalogue
//    (the new entry "Tondachziegel anthrazit matt" is offered);
//  - "Speichern" writes them into the building model (material_layer, dormer field material_front), a reload shows them again;
//  - no console error on the way.
// Screenshots go to the test's own output folder (test-results), nothing into the repository. Own project, reset before the test.
import { test, expect } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";
import { speichernUndWarten } from "./fixtures/entwurf.js";

const ANDERS = { geschosse: EFH_SOLL.geschosse.map((g) => (g.level === 1 ? { ...g, kniestock_m: 1 } : g)), material_layer: null, gauben: [] };
const DACH = "tondachziegel-anthrazit-matt-780";

test.describe("115-06 Materialien im Gebäudemodell", () => {
  test.setTimeout(300000);
  /** @type {string} */
  let projektId = "";
  test.beforeEach(async ({ request }) => { projektId = (await efhZuruecksetzen(request, ANDERS)).projekt.id; });

  test("Dachdeckung, Fensterrahmen und Gaubenfront aus dem Katalog, gespeichert im Modell", async ({ page, request }, testInfo) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    await nurLocalhost(page);
    /** @type {string[]} */
    const warnungen = [];
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });

    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await expect(page.getByLabel("Geschosse", { exact: true })).toHaveValue("2", { timeout: 30000 });

    // dormer: own front material
    await page.getByTestId("gaube-einfuegen").click();
    await expect(page.getByTestId("gaube-ergebnis")).toBeVisible({ timeout: 15000 });
    const front = page.getByTestId("gaube-material-front");
    await expect(front).toHaveValue("");
    await front.selectOption("titanzink-760");
    await expect(front).toHaveValue("titanzink-760");
    await expect(page.getByTestId("gaube-material-dach")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("gaube-material-3d.png") });

    // hull wall: roof covering and window frames of the whole model
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    await page.locator("[data-bim-plan2d] [data-huellwand]").first().dispatchEvent("click");
    const dach = page.getByTestId("material-dach");
    await expect(dach).toBeAttached({ timeout: 10000 });
    await expect(dach.locator(`option[value="${DACH}"]`)).toHaveCount(1);
    await dach.selectOption(DACH);
    await page.getByTestId("material-fensterrahmen").selectOption("aluminium-760");
    await expect(dach).toHaveValue(DACH);

    await speichernUndWarten(page);
    await expect.poll(async () => {
      const zeile = (await (await request.get(`/api/entities/BimModel?project_id=${encodeURIComponent(projektId)}`)).json())[0] || {};
      return JSON.stringify([zeile.material_layer?.dach, zeile.material_layer?.fenster_rahmen, (zeile.gauben || [])[0]?.material_front]);
    }, { timeout: 15000 }).toBe(JSON.stringify([DACH, "aluminium-760", "titanzink-760"]));

    // reload: the model gives the values back
    await page.reload();
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    await page.locator("[data-bim-plan2d] [data-huellwand]").first().dispatchEvent("click");
    await expect(page.getByTestId("material-dach")).toHaveValue(DACH, { timeout: 15000 });
    await expect(page.getByTestId("material-fensterrahmen")).toHaveValue("aluminium-760");
    await page.getByRole("button", { name: "Ansicht 3D" }).click();
    await page.screenshot({ path: testInfo.outputPath("material-3d.png") });

    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
