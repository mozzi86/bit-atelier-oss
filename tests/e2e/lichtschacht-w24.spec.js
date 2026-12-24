// Headless proof of work plan 2.5 on the neutral test house "Review EFH 108" (fixtures/efh108.js: 11.40 × 10.20 m, KG/EG/DG, gable
// roof): two basement windows (sill 0.75 m above the basement floor = −2.00 m) under the terrain per building corner (north ±0,00,
// south −1,20 m), one with a light well (east wall, middle → on the section plane A-A), one without (west wall).
//   - W-1118-24: the layer panel marks the window with a well and warns for the other; the basement plan draws the well; the inspector
//     shows its heights from the terrain and the warning of the other window, which goes away when its well is switched on; section A-A,
//     elevation east and the IFC carry the well; the grating kind is saved in the opening record.
//   - W-1118-27: the storey table shows the clear height of the ground floor (2.90 − 0.25 = 2.65 m); entering 2.50 m sets the storey
//     height to 2.75 m.
// Screenshots go to .planning/phases/124-befunde-wuensche/tmp-e2e/w24/. The record is reset before and after.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { speichernUndWarten } from "./fixtures/entwurf.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";
import { hausFeldOeffnen, geschossWaehlen } from "./fixtures/studioLeiste.js";

const ORDNER = path.join(".planning", "phases", "124-befunde-wuensche", "tmp-e2e", "w24");
const TUER = { ...EFH_SOLL.envOpenings[0], _idx: 1 };
const OST = { level: -1, edge: 1, kind: "window", typeId: "standard", u: 5.1, width: 1, height: 0.75, sill: 0.75, lichtschacht: {}, _idx: 2 };
const WEST = { level: -1, edge: 3, kind: "window", typeId: "standard", u: 2, width: 1, height: 0.75, sill: 0.75, _idx: 3 };
const GELAENDE = { punkte: [{ x: -5.7, z: -5.1, bestand_m: 0 }, { x: 5.7, z: -5.1, bestand_m: 0 }, { x: 5.7, z: 5.1, bestand_m: -1.2 }, { x: -5.7, z: 5.1, bestand_m: -1.2 }] };
const ZURUECK = { gelaende_layer: { punkte: [] }, autoFenster: null };

/** Console errors and warnings except the known offline / WebGL noise. @param {import("@playwright/test").Page} page */
function wache(page) {
  /** @type {string[]} */
  const warnungen = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(`${m.text()} @ ${m.location()?.url || "?"}`); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
  return warnungen;
}

const oeffnungWaehlen = (/** @type {import("@playwright/test").Page} */ page, /** @type {number} */ idx) =>
  page.evaluate((i) => /** @type {any} */ (window).__bitZeigen.bimAenderung.oeffnungWaehlen(i, "env"), idx);

test.describe("2.5 Kellerfenster mit Lichtschacht, lichte Höhe je Geschoss", () => {
  test.setTimeout(300000);
  test.beforeAll(() => { fs.mkdirSync(ORDNER, { recursive: true }); });
  test.afterAll(async ({ request }) => { await efhZuruecksetzen(request, ZURUECK); });

  test("Hinweis, Grundriss KG, Inspektor, Schnitt, Ansicht, IFC, Speichern, lichte Höhe", async ({ page, request }) => {
    const { projekt } = await efhZuruecksetzen(request, { ...ZURUECK, envOpenings: [TUER, OST, WEST], gelaende_layer: GELAENDE });
    await page.setViewportSize({ width: 1500, height: 1000 });
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await expect(page.getByLabel("Dachform")).toHaveValue("sattel", { timeout: 30000 });

    // ---- layer panel: the window with a well is marked, the other one warns ----
    const unter = page.getByTestId("gelaende-unter");
    await expect(unter.locator('[data-oeffnung="-1:1:window"][data-schacht="ja"]')).toHaveCount(1, { timeout: 30000 });
    await expect(unter.locator('[data-oeffnung="-1:3:window"][data-schacht="nein"]')).toHaveCount(1);
    // the whole list for the record (rule windows or the door may stand there too)
    fs.writeFileSync(path.join(ORDNER, "unter-gelaende.txt"), (await unter.locator("[data-schacht]").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-oeffnung")} ${e.textContent}`))).join("\n"));

    // ---- basement plan: the well with its grating ----
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    await geschossWaehlen(page, -1); // 115-09: storey strip
    const plan = page.locator("[data-bim-plan2d]");
    await expect(plan.locator('[data-lichtschacht="-1"]')).toHaveCount(1, { timeout: 20000 });
    await plan.screenshot({ path: path.join(ORDNER, "grundriss-kg.png") });

    // ---- inspector: heights of the east well from the terrain; west window warns until its well is on ----
    await oeffnungWaehlen(page, 2);
    await expect(page.getByTestId("oeffnung-lichtschacht")).toBeChecked({ timeout: 15000 });
    await expect(page.getByTestId("lichtschacht-hoehen")).toHaveAttribute("data-quelle", "gelaende");
    await expect(page.getByTestId("lichtschacht-hoehen")).toHaveAttribute("data-boden", "-2.15");
    await page.getByTestId("lichtschacht-rost").selectOption("befahrbar");
    await oeffnungWaehlen(page, 3);
    await expect(page.getByTestId("lichtschacht-pruefung")).toHaveAttribute("data-code", "ohne_schacht", { timeout: 15000 });
    await page.getByTestId("oeffnung-lichtschacht").check();
    await expect(page.getByTestId("lichtschacht-pruefung")).toHaveCount(0);
    await expect(plan.locator('[data-lichtschacht="-1"]')).toHaveCount(2);
    await expect(unter.locator('[data-oeffnung="-1:3:window"][data-schacht="ja"]')).toHaveCount(1);

    // ---- section A-A: the east well lies on the plane z = 0 ----
    await page.getByTestId("bim-ansicht-schnitt").click();
    await page.getByTestId("schnitt-achse").locator('[data-achse="x"]').click();
    await expect(page.locator("[data-bim-plan2d] [data-lichtschacht-schnitt]")).toHaveCount(1, { timeout: 20000 });
    await page.locator("[data-bim-plan2d]").screenshot({ path: path.join(ORDNER, "schnitt-a-a.png") });

    // ---- elevation east: grating line and the hidden well ----
    await page.getByTestId("bim-ansicht-ansicht").click();
    await page.getByTestId("ansicht-richtung").locator('[data-richtung="ost"]').click();
    await expect(page.getByTestId("ansicht-svg").locator('[data-ebene="lichtschacht"]').first()).toBeAttached({ timeout: 15000 });
    await page.getByTestId("bim-ansicht").screenshot({ path: path.join(ORDNER, "ansicht-ost.png") });

    // ---- IFC: two light wells ----
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Als IFC exportieren" }).click()]);
    const datei = path.join("test-results", "lichtschacht-w24.ifc");
    await dl.saveAs(datei);
    const ifc = fs.readFileSync(datei, "utf8");
    expect((ifc.match(/IFCBUILDINGELEMENTPROXY\('[^']+',\$,'Lichtschacht'/g) || []).length).toBe(2);
    expect(ifc).toContain("'Pset_BIT_Lichtschacht'");

    // ---- W-1118-27: clear height of the ground floor in the storey table; an entry sets the storey height ----
    await hausFeldOeffnen(page);
    await page.getByTestId("geschosshoehen").locator("summary").click();
    const lh = page.getByTestId("lichte-hoehe-0");
    await expect(lh).toHaveValue(/^2[.,]65$/, { timeout: 15000 });
    await lh.fill("2.5");
    await lh.press("Enter");
    await expect(page.getByTestId("geschosshoehe-0")).toHaveValue(/^2[.,]75$/, { timeout: 15000 });
    await expect(lh).toHaveValue(/^2[.,]5$/);

    // ---- saved: the well records and the storey height ----
    expect(await speichernUndWarten(page)).toBe("gespeichert");
    await expect.poll(async () => {
      const g = (await (await request.get(`/api/entities/BimModel?project_id=${projekt.id}`)).json())[0];
      const ost = g.envOpenings?.find((/** @type {any} */ o) => o._idx === 2), west = g.envOpenings?.find((/** @type {any} */ o) => o._idx === 3);
      return `${ost?.lichtschacht?.rost}|${!!west?.lichtschacht}|${g.geschosse?.find((/** @type {any} */ r) => r.level === 0)?.hoehe_m}`;
    }, { timeout: 20000 }).toBe("befahrbar|true|2.75");

    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
