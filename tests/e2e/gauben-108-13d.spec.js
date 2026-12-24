// Headless proof 108-13d on the neutral test house "Review EFH 108" (fixtures/efh108.js, gable roof 45°, knee wall 1.00 m in the DG):
//  - "Gaube einfügen" adds a shed dormer; the inspector's "Gaubenart" switches it to a cross gable (pitch = main pitch 45°, flush);
//  - the "Zurück" button (bim-undo) takes the switch back in one step, a second switch makes it a cross gable again;
//  - the DG plan draws the cross gable with one dashed ridge and two dashed valleys;
//  - a shed dormer offers the roof covering choice, a cross gable does not; no console error on the way.
// Screenshots go to the test's own output folder (test-results), nothing into the repository. Own project, reset before the test.
import { test, expect } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, EFH_SOLL, efhZuruecksetzen } from "./fixtures/efh108.js";
import { geschossWaehlen } from "./fixtures/studioLeiste.js";

const MIT_KNIESTOCK = { geschosse: EFH_SOLL.geschosse.map((g) => (g.level === 1 ? { ...g, kniestock_m: 1 } : g)) };

test.describe("108-13d Zwerchgiebel im Inspektor und im Grundriss", () => {
  test.setTimeout(300000);
  test.beforeEach(async ({ request }) => { await efhZuruecksetzen(request, MIT_KNIESTOCK); });

  test("Gaubenart Zwerchgiebel, Undo, First und Kehlen im DG-Grundriss", async ({ page }, testInfo) => {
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
    await expect(page.getByTestId("gaube-ergebnis")).toBeVisible({ timeout: 15000 });
    const typ = page.getByTestId("gaube-typ");
    await expect(typ).toHaveValue("schlepp");
    await expect(page.getByTestId("gaube-deckung")).toBeVisible();

    await typ.selectOption("zwerch");
    await expect(page.getByTestId("gaube-neigung")).toHaveValue("45");
    await expect(page.getByTestId("gaube-rueck")).toHaveValue("0");
    await expect(page.getByTestId("gaube-fehler")).toHaveCount(0);
    await expect(page.getByTestId("gaube-deckung")).toHaveCount(0);

    // one undo step takes the type switch back
    await page.getByTestId("bim-undo").click();
    await expect(typ).toHaveValue("schlepp");
    await expect(page.getByTestId("gaube-neigung")).toHaveValue("20");
    await typ.selectOption("zwerch");
    await expect(typ).toHaveValue("zwerch");
    await page.screenshot({ path: testInfo.outputPath("zwerch-3d.png") });

    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    await geschossWaehlen(page, 1); // 115-09: storey strip
    await expect(page.locator('[data-gaube-typ="zwerch"]')).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator("[data-gaube-first]")).toHaveCount(1);
    await expect(page.locator("[data-gaube-kehle]")).toHaveCount(2);
    await expect(page.locator("[data-gaube-first]")).toHaveAttribute("stroke-dasharray", "3 2");
    await page.screenshot({ path: testInfo.outputPath("zwerch-grundriss.png") });

    expect(warnungen, warnungen.join("\n")).toEqual([]);
  });
});
