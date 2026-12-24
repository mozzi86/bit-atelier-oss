// Headless proof 124-12 (W-1118-06, D-115-23) on the neutral test house "Review EFH 108" (fixtures/efh108.js: 11.40 × 10.20 m, KG/EG/DG,
// gable roof 45°) with a knee wall of 0.50 m on the DG row and one room in the DG along the north eave (x 0 … 4, z −5.10 … −1.10, 16 m²).
// Hand calculation (tests/unit/hoehenlinien-12412.test.js): DG floor 3.15 m, eaves 3.65 m → 1.00 m line 0.50 m and 2.00 m line 1.50 m in
// from both eaves (two pieces each); the room: < 1 m 2 m², 1–2 m 4 m², ≥ 2 m 10 m² → WoFlV 10 + 4/2 = 12.00 m² (75 %).
// Checked: the dashed lines with their labels in the DG floor plan (none in the EG), the WoFlV column of the DIN 277 table, the room
// inspector. Console clean. Screenshots go to .planning/phases/124-befunde-wuensche/tmp-e2e/124-12/. Own project, reset before the test.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";
import { geschossWaehlen } from "./fixtures/studioLeiste.js";

const ORDNER = path.join(".planning", "phases", "124-befunde-wuensche", "tmp-e2e", "124-12");
const RAUM = { _idx: 1, name: "Zimmer DG", level: 1, points: [{ x: 0, z: -5.1 }, { x: 4, z: -5.1 }, { x: 4, z: -1.1 }, { x: 0, z: -1.1 }] };

/** Console errors and warnings except the known offline / WebGL noise. @param {import("@playwright/test").Page} page */
function wache(page) {
  /** @type {string[]} */
  const warnungen = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
  return warnungen;
}

test.describe("124-12 Linien lichter Höhe und Wohnfläche nach WoFlV", () => {
  test.setTimeout(300000);
  test.beforeAll(() => { fs.mkdirSync(ORDNER, { recursive: true }); });

  test("DG-Grundriss mit 1,00/2,00-m-Linien, WoFlV in der DIN-277-Tabelle und im Raum", async ({ page, request }) => {
    await efhZuruecksetzen(request, {
      geschosse: EFH_SOLL.geschosse.map((g) => (g.level === 1 ? { ...g, kniestock_m: 0.5 } : g)),
      customZones: [RAUM],
    });
    await page.setViewportSize({ width: 1400, height: 1000 });
    await nurLocalhost(page);
    const warnungen = wache(page);
    try {
      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
      await expect(page.getByLabel("Dachform")).toHaveValue("sattel", { timeout: 30000 });

      // ---- EG plan: no lines ----
      await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
      await geschossWaehlen(page, 0); // 115-09: storey strip
      await expect(page.locator("[data-bim-plan2d] svg").first()).toBeVisible();
      await expect(page.locator("[data-lichte-hoehe]")).toHaveCount(0);

      // ---- DG plan: both lines, two pieces each, labelled after D-115-23 ----
      await geschossWaehlen(page, 1);
      await expect(page.locator('[data-lichte-hoehe="1"]')).toHaveAttribute("data-segmente", "2", { timeout: 15000 });
      await expect(page.locator('[data-lichte-hoehe="2"]')).toHaveAttribute("data-segmente", "2");
      await expect(page.locator('[data-lichte-hoehe="1"]')).toContainText("1.00 m L.H.");
      await expect(page.locator('[data-lichte-hoehe="2"]')).toContainText("2.00 m L.H.");
      await page.locator("[data-bim-plan2d]").first().screenshot({ path: path.join(ORDNER, "dg-grundriss-hoehenlinien.png") });

      // ---- DIN 277 table: WoFlV column, DG row 12.00 m² ----
      await page.getByRole("button", { name: "Zone", exact: true }).click();
      await page.getByTestId("din277-zeigen").click();
      const dg = page.getByTestId("din277-zeile").and(page.locator('[data-level="1"]'));
      await expect(dg.getByTestId("din277-woflv")).toHaveText("12.00");
      await expect(page.getByTestId("din277-woflv-gesamt")).toHaveText("12.00");
      await page.getByTestId("din277-tabelle").screenshot({ path: path.join(ORDNER, "din277-woflv.png") });

      // ---- room inspector: WoFlV 12.00 m² (75 %) by clear height ----
      await page.getByRole("button", { name: "Pfeil", exact: true }).click();
      const flaeche = page.locator("[data-bim-plan2d] svg").first();
      await flaeche.scrollIntoViewIfNeeded();
      const q = await flaeche.evaluate((el) => {
        const s = /** @type {SVGSVGElement} */ (el);
        const k = Number(s.dataset.planSkala), x0 = Number(s.dataset.planX0), z0 = Number(s.dataset.planZ0);
        const p = new window.DOMPoint((2 - x0) * k, (-2 - z0) * k).matrixTransform(/** @type {DOMMatrix} */ (s.getScreenCTM()));
        return { x: p.x, y: p.y };
      });
      await page.mouse.move(q.x, q.y);
      await page.mouse.click(q.x, q.y);
      await expect(page.getByTestId("raum-woflv")).toHaveText("12.00 m² (75 %)", { timeout: 15000 });
      await expect(page.getByTestId("raum-woflv")).toHaveAttribute("data-regel", "dachschraege");
    } finally {
      await efhZuruecksetzen(request);
    }
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
