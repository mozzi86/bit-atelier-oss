// Headless proof 108-04 (+ 124-10 × 108-10b) on the neutral test house "Review EFH 108" (fixtures/efh108.js: 11.40 × 10.20 m, KG/EG/DG,
// gable roof, own entrance door on edge 0 = the north wall). Added for this test: a floor-to-ceiling window with fixed lower glazing
// (124-10, "raumhochFest") on the north wall and the terrain per building corner (north −12,50 m, south ±0,00).
//   - plan: the rule windows come from the one list — none on the north edge (own openings there, D-EFH-03), two on east/west, three
//     on the south edge; the edge switch in the inspector of a rule window removes them, the undo command brings them back;
//   - inspector of the raumhoch window: fall-protection default 1.10 m (fall height 12.5 m > 12 m, BayBO Art. 36 Abs. 4) from the terrain;
//   - section A-A (back wall = north wall): the own openings with the transom of the fixed lower glazing.
// Screenshots go to .planning/phases/108-efh-satteldach/tmp-e2e/108-04/. The record is reset before and after (envOpenings, terrain).
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";

const ORDNER = path.join(".planning", "phases", "108-efh-satteldach", "tmp-e2e", "108-04");
const TUER = { ...EFH_SOLL.envOpenings[0], _idx: 1 };
const RAUMHOCH = { level: 0, edge: 0, kind: "window", typeId: "raumhochFest", u: 8, _idx: 2 };
const GELAENDE = { punkte: [{ x: -5.7, z: -5.1, bestand_m: -12.5 }, { x: 5.7, z: -5.1, bestand_m: -12.5 }, { x: 5.7, z: 5.1, bestand_m: 0 }, { x: -5.7, z: 5.1, bestand_m: 0 }] };
const ZURUECK = { gelaende_layer: { punkte: [] }, autoFenster: null };

/** Console errors and warnings except the known offline / WebGL noise. @param {import("@playwright/test").Page} page */
function wache(page) {
  /** @type {string[]} */
  const warnungen = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(`${m.text()} @ ${m.location()?.url || "?"}`); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
  return warnungen;
}

/** Runs one command of the studio's command table (the line interface the other specs use). */
const befehl = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.evaluate(
  (i) => JSON.parse(/** @type {any} */ (window).__bitBefehle.zeileBearbeiten(JSON.stringify({ id: 1, method: "ausfuehren", params: { befehl: i, params: {} } }))), id);

test.describe("108-04 Regelfenster und Eingang aus einer Quelle", () => {
  test.setTimeout(300000);
  test.beforeAll(() => { fs.mkdirSync(ORDNER, { recursive: true }); });
  test.afterAll(async ({ request }) => { await efhZuruecksetzen(request, ZURUECK); });

  test("Grundriss aus der Liste, Kantenschalter mit Rückgängig, Absturzhöhe aus dem Gelände, Schnitt mit Riegel", async ({ page, request }) => {
    await efhZuruecksetzen(request, { ...ZURUECK, envOpenings: [TUER, RAUMHOCH], gelaende_layer: GELAENDE });
    await page.setViewportSize({ width: 1500, height: 1000 });
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await expect(page.getByLabel("Dachform")).toHaveValue("sattel", { timeout: 30000 });

    // ---- plan: rule windows of the one list ----
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    const plan = page.locator("[data-bim-plan2d]");
    const regel = (/** @type {string} */ k) => plan.locator(`[data-regelfenster="${k}"]`);
    await expect(regel("0:1")).toHaveCount(2, { timeout: 20000 });
    await expect(regel("0:3")).toHaveCount(2);
    await expect(regel("0:2")).toHaveCount(3);
    await expect(regel("0:0")).toHaveCount(0); // D-EFH-03: own door and window on the north edge
    await expect(plan.locator("[data-eingang-symbol]")).toHaveCount(0); // D-EFH-04: own ground-floor door → no automatic entrance
    await plan.screenshot({ path: path.join(ORDNER, "grundriss.png") });

    // ---- edge switch in the inspector of a rule window, one undo step ----
    await regel("0:1").first().dispatchEvent("click");
    const schalter = page.getByTestId("regelfenster-kante");
    await expect(schalter).toHaveValue("auto", { timeout: 15000 });
    await schalter.selectOption("aus");
    await expect(regel("0:1")).toHaveCount(0);
    await befehl(page, "zeichnen-rueckgaengig");
    await expect(regel("0:1")).toHaveCount(2, { timeout: 15000 });

    // ---- 124-10 × 108-10b: fall protection from the terrain in front of the north wall (12.5 m fall → 1.10 m) ----
    await page.evaluate(() => /** @type {any} */ (window).__bitZeigen.bimAenderung.oeffnungWaehlen(2, "env"));
    await expect(page.getByTestId("oeffnung-absturzhoehe")).toHaveAttribute("placeholder", "1.10", { timeout: 15000 });

    // ---- section A-A: back wall = north wall, the own openings with the transom ----
    await page.getByTestId("bim-ansicht-schnitt").click();
    await page.getByTestId("schnitt-achse").locator('[data-achse="x"]').click();
    const schnitt = page.locator("[data-bim-plan2d]");
    await expect(schnitt.locator('[data-schnitt-oeffnung][data-quelle="eigen"]')).toHaveCount(2, { timeout: 20000 });
    await expect(schnitt.locator("[data-riegel]")).toHaveCount(1);
    await schnitt.screenshot({ path: path.join(ORDNER, "schnitt-a-a.png") });

    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
