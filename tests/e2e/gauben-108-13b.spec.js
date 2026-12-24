// Headless proof 2.3 / W-1118-05, W-1118-25 (108-13b) on the neutral test house "Review EFH 108" (fixtures/efh108.js: 11.40 × 10.20 m,
// KG/EG/DG, gable roof 45°), here with a knee wall of 1.00 m in the DG (reset with that storey table):
//  - "Gaube einfügen" adds a shed dormer on the first eave (edge 0, centred) and opens the inspector;
//  - "fassadenbündig" sets the setback to 0: the dormer still computes (no "front-im-dach"), the slope limit comes from the main roof;
//  - "bodentief" makes the window floor-length: no warning, the knee-wall part is reported as an opening of the outer wall;
//  - the DG plan draws the dormer dashed (outline and front) and a hull window symbol in the knee wall;
//  - in section B-B (plane x = 0, through the centred dormer) the dormer is cut, in A-A it is seen in elevation;
//  - no console error on the way. Screenshots go to the test's own output folder (test-results), nothing into the repository.
// Own project, reset before the test.
import { test, expect } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";
import { geschossWaehlen } from "./fixtures/studioLeiste.js";

const MIT_KNIESTOCK = { geschosse: EFH_SOLL.geschosse.map((g) => (g.level === 1 ? { ...g, kniestock_m: 1 } : g)) };

test.describe("2.3 Gauben bündig, bodentief, Grundriss, Schnitt", () => {
  test.setTimeout(300000);
  test.beforeEach(async ({ request }) => { await efhZuruecksetzen(request, MIT_KNIESTOCK); });

  test("bündige Gaube mit bodentiefem Fenster", async ({ page }, testInfo) => {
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

    await page.getByTestId("gaube-einfuegen").click();
    const ergebnis = page.getByTestId("gaube-ergebnis");
    await expect(ergebnis).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("gaube-kante")).toHaveValue("0");
    // slope limit from the 45° main roof (gaubeGrenzen: main slope − 1°)
    await expect(page.getByTestId("gaube-neigung")).toHaveAttribute("max", "44");

    await page.getByTestId("gaube-buendig").check();
    await expect(page.getByTestId("gaube-rueck")).toHaveValue("0");
    await expect(page.getByTestId("gaube-fehler")).toHaveCount(0);
    await expect(ergebnis).toBeVisible();
    await page.getByTestId("gaube-bodentief").check();
    await expect(page.getByTestId("gaube-warnungen")).toHaveCount(0);
    await expect(page.getByTestId("gaube-kniestock")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("gaube-3d.png") });

    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    // the DG is the top storey: the dormer is drawn there dashed; the knee-wall window is a hull opening symbol of the DG
    await geschossWaehlen(page, 1); // 115-09: storey strip
    await expect(page.locator("[data-gaube]")).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator('[data-gaube-front="buendig"]')).toHaveAttribute("stroke-dasharray", "3 2");
    await page.screenshot({ path: testInfo.outputPath("gaube-grundriss.png") });

    await page.getByRole("button", { name: "Ansicht Schnitt" }).click();
    /** @type {Record<string, string>} */
    const geschnitten = {};
    for (const achse of ["x", "z"]) {
      await page.locator(`[data-testid="schnitt-achse"] [data-achse="${achse}"]`).click();
      await expect(page.locator(`[data-testid="schnitt-achse"] [data-achse="${achse}"]`)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("[data-gaube-schnitt]")).toHaveCount(1, { timeout: 15000 });
      geschnitten[achse] = (await page.locator("[data-gaube-schnitt]").getAttribute("data-geschnitten")) || "";
      await page.locator("svg:has([data-gaube-schnitt])").screenshot({ path: testInfo.outputPath(`gaube-schnitt-${achse}.png`) });
    }
    expect(geschnitten).toEqual({ x: "0", z: "1" });
    await expect(page.locator('[data-gaube-teil="front"]')).toHaveCount(1);

    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
