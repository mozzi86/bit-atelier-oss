// Headless proof 108-10b (W-1118-23) on the neutral test house "Review EFH 108" (fixtures/efh108.js: 11.40 × 10.20 m, KG/EG/DG, gable
// roof, entrance door on edge 0 = the north wall): the existing ground is typed at the four corners in the card "Gelände je
// Gebäudeecke" (north ±0,00, south −1,20 m). Then the layer panel names the source, the visible plinth on the south side and the stair
// at the entrance (north: ground level, no stair); the section and the four elevations show the terrain; the points are stored in
// `gelaende_layer` and survive a reload. Screenshots go to .planning/phases/108-efh-satteldach/tmp-e2e/108-10b/. Own project, reset
// before the test (gelaende_layer emptied).
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, efhZuruecksetzen } from "./fixtures/efh108.js";

const ORDNER = path.join(".planning", "phases", "108-efh-satteldach", "tmp-e2e", "108-10b");

/** Console errors and warnings except the known offline / WebGL noise. @param {import("@playwright/test").Page} page */
function wache(page) {
  /** @type {string[]} */
  const warnungen = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(`${m.text()} @ ${m.location()?.url || "?"}`); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
  return warnungen;
}

/** Opens the BIM studio of the test house and waits for the loaded record. @param {import("@playwright/test").Page} page */
async function studioOeffnen(page) {
  await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
  await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
  await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
  await expect(page.getByLabel("Dachform")).toHaveValue("sattel", { timeout: 30000 });
}

/** Stored terrain points of the test house record. @param {import("@playwright/test").APIRequestContext} request @param {string} projektId */
async function gespeichertePunkte(request, projektId) {
  const r = await request.get(`/api/entities/BimModel?project_id=${encodeURIComponent(projektId)}`);
  return (await r.json())[0]?.gelaende_layer?.punkte ?? [];
}

test.describe("108-10b Gelände je Gebäudeecke, Ansichten, Kellersockel, Außentreppe", () => {
  test.setTimeout(300000);
  test.beforeAll(() => { fs.mkdirSync(ORDNER, { recursive: true }); });

  test("Ecken eingeben: Quelle, Sockel Süd, Eingang Nord ebenerdig, Ansichten mit Gelände, gespeichert", async ({ page, request }) => {
    const { projekt } = await efhZuruecksetzen(request, { gelaende_layer: { punkte: [] } });
    await page.setViewportSize({ width: 1500, height: 1000 });
    await nurLocalhost(page);
    const warnungen = wache(page);
    await studioOeffnen(page);

    const karte = page.getByTestId("gelaende-ecken");
    await expect(karte).toBeVisible({ timeout: 30000 });
    await expect(karte.getByTestId("gelaende-ecke")).toHaveCount(4);
    // corners of the footprint in their order: NW, NO, SO, SW (x east, z south)
    const hoehen = { 0: "0", 1: "0", 2: "-1,2", 3: "-1,2" };
    for (const [i, h] of Object.entries(hoehen)) {
      const feld = page.getByTestId(`gelaende-ecke-bestand-${i}`);
      await feld.fill(h);
      await feld.press("Enter");
    }
    await expect(page.getByTestId("gelaende-bestand-quelle")).toContainText("Höhen je Gebäudeecke");
    await expect(page.getByTestId("gelaende-sockel")).toContainText("S ");
    // the entrance door sits on the north wall (edge 0) at ±0,00 = ground there: no stair
    await expect(page.getByTestId("gelaende-treppe")).toHaveAttribute("data-stufen", "0");
    await karte.screenshot({ path: path.join(ORDNER, "karte.png") });

    // stored as terrain points (debounced save of the layer)
    await expect.poll(async () => (await gespeichertePunkte(request, projekt.id)).length, { timeout: 15000 }).toBe(4);
    const pts = await gespeichertePunkte(request, projekt.id);
    expect(pts.find((/** @type {any} */ p) => p.z > 0 && p.x > 0)?.bestand_m).toBe(-1.2);

    // ---- elevations: south shows the plinth and the terrain line, east the gable ----
    await page.getByTestId("bim-ansicht-ansicht").click();
    await expect(page.getByTestId("bim-ansicht")).toBeVisible();
    const svg = page.getByTestId("ansicht-svg");
    await expect(svg.locator('[data-ebene="sockel"]')).toHaveCount(2);
    await expect(svg.locator('[data-ebene="gelaende_bestand"]')).toHaveCount(1);
    await expect(svg).toContainText("Ansicht Süd");
    await page.getByTestId("bim-ansicht").screenshot({ path: path.join(ORDNER, "ansicht-sued.png") });
    await page.getByTestId("ansicht-richtung").locator('[data-richtung="nord"]').click();
    await expect(svg).toContainText("Ansicht Nord");
    await expect(svg.locator('[data-ebene="sockel"]')).toHaveCount(0);
    await page.getByTestId("ansicht-richtung").locator('[data-richtung="ost"]').click();
    await expect(svg).toContainText("Ansicht Ost");
    await page.getByTestId("bim-ansicht").screenshot({ path: path.join(ORDNER, "ansicht-ost.png") });

    // ---- section B-B follows the same ground ----
    await page.getByTestId("bim-ansicht-schnitt").click();
    await expect(page.getByTestId("schnitt-gelaende")).toBeVisible({ timeout: 15000 });

    // ---- reload: the points come back ----
    await page.reload();
    await studioOeffnen(page);
    await expect(page.getByTestId("gelaende-ecke-bestand-2")).toHaveValue("-1,20", { timeout: 30000 });
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
