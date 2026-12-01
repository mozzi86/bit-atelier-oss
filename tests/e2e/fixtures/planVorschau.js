// 115-10: every plan output of the BIM studio (PDF, DXF, plan set, PDF of a saved view) opens the preview dialog first. This helper
// is the one way the specs go through it: click the output button, wait until the sheet is built (the info line names the DIN
// format), then "… ausgeben". Use it inside Promise.all with page.waitForEvent("download") like the plain click before.
//
// In:  page, the locator of the output button, optional dialog settings applied before the output (scale, plan type).
// Out: resolves after the output button of the dialog was clicked; the dialog closes itself after the output.
import { expect } from "@playwright/test";

/**
 * @param {import("@playwright/test").Page} page
 * @param {import("@playwright/test").Locator} knopf output button in the folder panel (bim-plan-pdf, bim-plan-dxf, …)
 * @param {{massstab?: number, planart?: string}} [o]
 */
export async function ausgabeUeberVorschau(page, knopf, o = {}) {
  await knopf.click();
  const dialog = page.getByTestId("plan-vorschau");
  await expect(dialog).toBeVisible({ timeout: 30000 });
  if (o.massstab) await dialog.getByTestId("plan-vorschau-massstab").selectOption(String(o.massstab));
  if (o.planart) await dialog.getByTestId("plan-vorschau-planart").selectOption(o.planart);
  await expect(dialog.getByTestId("plan-vorschau-info")).toHaveAttribute("data-format", /^A\d/, { timeout: 120000 });
  await expect(dialog.getByTestId("plan-vorschau-ausgeben")).toBeEnabled({ timeout: 120000 });
  await dialog.getByTestId("plan-vorschau-ausgeben").click();
}
