// Headless proof 115-08 (W-1115-08) on the neutral test house "Review EFH 108" (fixtures/efh108.js: 11.40 × 10.20 m, KG/EG/DG, gable
// roof). Added for this test: a straight stair in the ground floor at z = −2 (tread boxes from z −2.5 to −1.5), i.e. BEHIND the standard
// section line A-A (z = 0, looking towards −z).
//   (1) floor plan: both section lines A-A / B-B are drawn (DIN 1356-1), through the origin;
//   (2) drag A-A onto z = −2.00 → the plan line moves (5 cm grid), a click on its letter turns the view round;
//   (3) section A-A: cut at −2.00 in the turned-round direction — the stair is now CUT; "Schnittlage zurücksetzen" puts the line back
//       (stair seen again), the undo command brings the moved line back (one undo step per action);
//   (4) a record that carries the field opens with the line at the stored position (load path).
// Screenshots go to .planning/phases/115-bedienung-gebaeudemodell/tmp-e2e/115-08/. The record is reset before and after.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, efhZuruecksetzen } from "./fixtures/efh108.js";

const ORDNER = path.join(".planning", "phases", "115-bedienung-gebaeudemodell", "tmp-e2e", "115-08");
const TREPPE = { _idx: 7, level: 0, start: { x: 1, z: -2 }, richtung_grad: 0, breite_m: 1 };
const ZURUECK = { customStairs: [], schnittLinien: null };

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

/**
 * Screen point (client px) of a model point in the floor plan — through the plan frame of the svg (data-plan-skala / -x0 / -z0) and the
 * screen matrix of the drag target.
 * @param {import("@playwright/test").Page} page @param {{x: number, z: number}} p model metres
 */
const bildschirmPunkt = (page, p) => page.evaluate(({ x, z }) => {
  const svg = /** @type {SVGSVGElement} */ (document.querySelector('[data-testid="bim-plan"]'));
  const ziel = /** @type {SVGGraphicsElement} */ (document.querySelector('[data-testid="schnittlinie-x"]'));
  const s = Number(svg.dataset.planSkala), x0 = Number(svg.dataset.planX0), z0 = Number(svg.dataset.planZ0);
  const pt = svg.createSVGPoint();
  pt.x = (x - x0) * s; pt.y = (z - z0) * s;
  const q = pt.matrixTransform(/** @type {DOMMatrix} */ (ziel.getScreenCTM()));
  return { x: q.x, y: q.y };
}, p);

test.describe("115-08 Schnittlinie im Grundriss, Schnitt verschiebbar", () => {
  test.setTimeout(300000);
  test.beforeAll(() => { fs.mkdirSync(ORDNER, { recursive: true }); });
  test.afterAll(async ({ request }) => { await efhZuruecksetzen(request, ZURUECK); });

  test("Linie ziehen und umkehren, Schnitt folgt, Zurücksetzen und Rückgängig", async ({ page, request }) => {
    await efhZuruecksetzen(request, { ...ZURUECK, customStairs: [TREPPE] });
    await page.setViewportSize({ width: 1500, height: 1000 });
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });

    // (1) both lines in the plan, through the origin
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    const plan = page.locator("[data-bim-plan2d]");
    const aa = plan.locator('[data-schnittlinie="x"]');
    await expect(aa).toHaveAttribute("data-lage", "0.00", { timeout: 20000 });
    await expect(plan.locator('[data-schnittlinie="z"]')).toHaveAttribute("data-lage", "0.00");
    await expect(aa.locator("text")).toHaveCount(2);

    // (2) drag A-A onto z = −2
    const von = await bildschirmPunkt(page, { x: -3, z: 0 });
    const nach = await bildschirmPunkt(page, { x: -3, z: -2 });
    await page.mouse.move(von.x, von.y);
    await page.mouse.down();
    await page.mouse.move(von.x, (von.y + nach.y) / 2, { steps: 4 });
    await page.mouse.move(nach.x, nach.y, { steps: 4 });
    await page.mouse.up();
    await expect(aa).toHaveAttribute("data-lage", "-2.00", { timeout: 10000 });
    await page.getByTestId("schnittlinie-umkehren-x").dispatchEvent("click");
    await expect(aa).toHaveAttribute("data-umgekehrt", "1");
    await plan.screenshot({ path: path.join(ORDNER, "grundriss-schnittlinie.png") });

    // (3) section A-A follows: moved and turned round, the stair is cut
    await page.getByTestId("bim-ansicht-schnitt").click();
    await page.getByTestId("schnitt-achse").locator('[data-achse="x"]').click();
    const schnitt = page.locator("[data-bim-plan2d] svg").first();
    await expect(schnitt).toHaveAttribute("data-schnitt-lage", "-2.00", { timeout: 20000 });
    await expect(schnitt).toHaveAttribute("data-schnitt-umgekehrt", "1");
    await expect(page.locator('[data-treppe-schnitt="geschnitten"]')).toHaveCount(1);
    await page.locator("[data-bim-plan2d]").screenshot({ path: path.join(ORDNER, "schnitt-a-a-verschoben.png") });
    // reset: back through the origin, the stair is seen behind the line again
    await page.getByTestId("schnitt-lage-zuruecksetzen").click();
    await expect(schnitt).not.toHaveAttribute("data-schnitt-lage", /./);
    await expect(page.locator('[data-treppe-schnitt="ansicht"]')).toHaveCount(1);
    await expect(page.getByTestId("schnitt-lage-zuruecksetzen")).toHaveCount(0);
    // one undo step brings the moved / turned line back
    await befehl(page, "zeichnen-rueckgaengig");
    await expect(schnitt).toHaveAttribute("data-schnitt-lage", "-2.00", { timeout: 15000 });
    await expect(page.locator('[data-treppe-schnitt="geschnitten"]')).toHaveCount(1);

    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });

  test("gespeicherte Schnittlage wird geladen (Grundriss und Schnitt B-B)", async ({ page, request }) => {
    await efhZuruecksetzen(request, { ...ZURUECK, schnittLinien: { z: { lage_m: 1.5, umgekehrt: false } } });
    await page.setViewportSize({ width: 1500, height: 1000 });
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    await expect(page.locator('[data-bim-plan2d] [data-schnittlinie="z"]')).toHaveAttribute("data-lage", "1.50", { timeout: 20000 });
    await expect(page.locator('[data-bim-plan2d] [data-schnittlinie="x"]')).toHaveAttribute("data-lage", "0.00");
    await page.getByTestId("bim-ansicht-schnitt").click();
    await page.getByTestId("schnitt-achse").locator('[data-achse="z"]').click();
    await expect(page.locator("[data-bim-plan2d] svg").first()).toHaveAttribute("data-schnitt-lage", "1.50", { timeout: 20000 });
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
