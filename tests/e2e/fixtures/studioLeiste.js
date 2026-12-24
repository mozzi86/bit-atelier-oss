// 115-09: helpers for the ordered BIM studio header — the house settings sit in the fold-out field "Haus" (D-115-02) and the
// current storey is a strip of buttons at the drawing instead of a select (D-115-03). Specs that change a house setting or the
// current storey go through these two functions, so the next move of a control changes one file.
//
// In:  a Playwright page with the BIM studio open. Out: nothing (actions only).
import { expect } from "@playwright/test";

/**
 * Opens the field "Haus" below the studio head row when it is closed (idempotent; the field stays open until toggled).
 * @param {import("@playwright/test").Page} page
 */
export async function hausFeldOeffnen(page) {
  const knopf = page.getByTestId("haus-oeffnen");
  if ((await knopf.getAttribute("aria-expanded")) !== "true") await knopf.click();
  await expect(page.getByTestId("haus-feld")).toBeVisible();
}

/**
 * Picks the current storey in the storey strip at the drawing.
 * @param {import("@playwright/test").Page} page
 * @param {number|string} ebene storey level (number or its string, e.g. "1", "-1") or the storey name with `{ name: true }`
 * @param {{name?: boolean}} [opt] name: true = `ebene` is the visible storey name ("1. OG")
 */
export async function geschossWaehlen(page, ebene, opt = {}) {
  const leiste = page.getByTestId("bim-geschoss");
  const knopf = opt.name
    ? leiste.getByRole("button", { name: String(ebene), exact: true })
    : page.getByTestId(`bim-geschoss-${Number(ebene)}`);
  await knopf.click();
  await expect(knopf).toHaveAttribute("aria-pressed", "true");
}
