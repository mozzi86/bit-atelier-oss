// Headless proof 115-09 (W-1115-09, D-115-01 … D-115-05) on the neutral test house "Review EFH 108" (fixtures/efh108.js:
// KG/EG/DG, gable roof 45°): the studio head row has the zones Haus · Ansicht · Ausgabe; the house settings sit in the fold-out field
// "Haus" (closed at start, summary line in the button); the current storey is a strip at the drawing (top storey on top, Page Up /
// Page Down); the tool box has the groups Auswahl · Planung · Sichten · Dokumentation with "Gaube / Vordach / Treppe einfügen" in
// Planung. Screenshots of the header go to .planning/phases/115-bedienung-gebaeudemodell/sichtpruefung/ (test house only).
// Own project, reset before the test; the shared test house is not touched.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { EFH_PROJEKT, efhZuruecksetzen } from "./fixtures/efh108.js";
import { hausFeldOeffnen } from "./fixtures/studioLeiste.js";

const ORDNER = path.join(".planning", "phases", "115-bedienung-gebaeudemodell", "sichtpruefung");

test("115-09 Kopfzeile in drei Zonen, Haus-Feld, Geschossleiste, vier Werkzeuggruppen", async ({ page, request }) => {
  test.setTimeout(240000);
  fs.mkdirSync(ORDNER, { recursive: true });
  await efhZuruecksetzen(request);
  await page.setViewportSize({ width: 1440, height: 900 });
  await nurLocalhost(page);
  /** @type {string[]} */
  const warnungen = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });

  await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(EFH_PROJEKT)}&tab=bim`);
  await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 90000 });
  await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
  await expect(page.getByLabel("Geschosse", { exact: true })).toHaveValue("2", { timeout: 30000 });

  // ---- D-115-02: the house field is closed, the button carries the summary ----
  await expect(page.getByTestId("haus-feld")).toBeHidden();
  await expect(page.getByTestId("haus-oeffnen")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("haus-zusammenfassung")).toHaveText("2 Geschosse · 1 UG · Satteldach 45°");

  // ---- D-115-01: output zone holds exposé, sheet set and IFC; the storey select is gone from the head row ----
  const ausgabe = page.getByTestId("bim-zone-ausgabe");
  await expect(ausgabe.getByTestId("expose-oeffnen")).toBeVisible();
  await expect(ausgabe.getByRole("button", { name: "Mappe ein-/ausblenden" })).toBeVisible();
  await expect(ausgabe.getByRole("button", { name: "Als IFC exportieren" })).toBeVisible();
  await expect(page.getByTestId("bim-kopf-rechts").locator("select[aria-label='Geschoss wählen']")).toHaveCount(0);

  // ---- D-115-05: four tool groups, insert buttons in "Planung" ----
  for (const g of ["auswahl", "planung", "sichten", "dokumentation"]) await expect(page.getByTestId(`bim-gruppe-${g}`)).toBeVisible();
  const einfuegen = page.getByTestId("bim-einfuegen");
  for (const id of ["gaube-einfuegen", "vordach-einfuegen", "treppe-einfuegen"]) await expect(einfuegen.getByTestId(id)).toBeVisible();
  await expect(einfuegen.getByTestId("gaube-einfuegen")).toBeEnabled(); // gable roof: dormers allowed

  // ---- D-115-03: storey strip, top storey on top, the active one pressed; Page Up / Page Down step ----
  await page.getByTestId("bim-ansicht-grundriss").click();
  const leiste = page.getByTestId("bim-geschoss");
  await expect(leiste.getByRole("button")).toHaveText(["DG", "EG", "KG"]);
  await expect(page.getByTestId("bim-geschoss-0")).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(1200);
  await page.getByTestId("bim-studio").screenshot({ path: path.join(ORDNER, "115-09-leiste-nachher.png") });
  await page.getByTestId("bim-geschoss-0").click(); // focus inside the studio for the keys
  await page.keyboard.press("PageUp");
  await expect(leiste).toHaveAttribute("data-level", "1");
  await page.keyboard.press("PageUp"); // top storey: stays
  await expect(leiste).toHaveAttribute("data-level", "1");
  await page.keyboard.press("PageDown");
  await page.keyboard.press("PageDown");
  await expect(leiste).toHaveAttribute("data-level", "-1");
  await expect(page.getByTestId("bim-geschoss--1")).toHaveAttribute("aria-pressed", "true");

  // ---- house field open: storeys, basements, roof, rule windows, glazing, entrance; summary follows a change ----
  await hausFeldOeffnen(page);
  const feld = page.getByTestId("haus-feld");
  for (const id of ["bim-geschosse", "untergeschosse", "geschosshoehen", "dach-ifc", "eingang-auto", "verglasung-ug"]) await expect(feld.getByTestId(id)).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByTestId("bim-studio").screenshot({ path: path.join(ORDNER, "115-09-haus-offen.png") });
  await feld.getByLabel("Dachform").selectOption("flach");
  await expect(page.getByTestId("haus-zusammenfassung")).toHaveText("2 Geschosse · 1 UG · Flachdach");
  await expect(einfuegen.getByTestId("gaube-einfuegen")).toBeDisabled();
  await page.getByTestId("haus-oeffnen").click();
  await expect(feld).toBeHidden();

  expect(warnungen, warnungen.join("\n")).toEqual([]);
});
