// Headless proof 124-10 / 124-11: a floor-to-ceiling window with fixed lower glazing and the project glazing, end to end in the BIM studio.
// A stored record with the type "raumhochFest" and a project default `verglasung` loads into the studio (project fields filled); the
// inspector shows the fall-protection default (0.90 m), the DIN 18008-4 hint and the glazing fields with the project values as placeholders;
// own values (fall protection 1.00 m, g 0.30) reach the model, the floor plan mark and the IFC (DOUBLE_PANEL_HORIZONTAL,
// Pset_BIT_Absturzsicherung, Pset_BIT_Verglasung with the origin of each value); after "Speichern" the record holds them. Own project.
import { test, expect } from "./fixtures/base.js";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { speichernUndWarten } from "./fixtures/entwurf.js";
import fs from "node:fs";
import path from "node:path";

const NAME = "E2E Fenster Verglasung 124";
const ORDNER = path.join("test-results", "fenster-verglasung-124");

const hook = (page, name, ...args) => page.evaluate(([n, a]) => /** @type {any} */ (window).__bitZeigen.bimAenderung[n](...a), [name, args]);
const modellStand = (page) => hook(page, "modell");

test.describe("124-10/124-11 Fenster raumhoch mit Festverglasung, Verglasung je Projekt und Fenster", () => {
  test.setTimeout(240000);

  test("Laden, Inspektor, eigene Werte, Grundriss, IFC, Speichern", async ({ page, request }) => {
    await page.setViewportSize({ width: 1500, height: 1000 });
    fs.mkdirSync(ORDNER, { recursive: true });
    let id = null;
    try {
      await nurLocalhost(page);
      const warnungen = [];
      page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
      page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
      for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(NAME)}`)).json()) await request.delete(`/api/entities/Project/${alt.id}`);
      id = (await (await request.post("/api/entities/Project", { data: { name: NAME, build_kind: "neubau", status: "concept" } })).json()).id;
      await request.post("/api/entities/BimModel", { data: {
        project_id: id, storeys: 2, storeyHeight: 3,
        verglasung: { ug: 0.5, uw: 0.7, g: 0.45 },
        customWalls: [{ a: { x: -9, z: -5 }, b: { x: -3, z: -5 }, level: 0, thickness: 0.3, height: 3, _idx: 1 }],
        customWindows: [{ kind: "window", typeId: "raumhochFest", wallIdx: 1, u: 3, _idx: 2 }],
      } });

      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });

      // ---- the project default is loaded into the studio ----
      await expect(page.getByTestId("verglasung-ug")).toHaveValue("0.5", { timeout: 20000 });
      await expect(page.getByTestId("verglasung-g")).toHaveValue("0.45");

      // ---- inspector: fall-protection default 0.90 m (fall height 0 m), hint, glazing placeholders = project values ----
      await hook(page, "oeffnungWaehlen", 2);
      await expect(page.getByTestId("oeffnung-absturzhoehe")).toHaveAttribute("placeholder", "0.90");
      await expect(page.getByTestId("oeffnung-absturz-hinweis")).toContainText("DIN 18008-4");
      await expect(page.getByTestId("oeffnung-ug")).toHaveAttribute("placeholder", "0,5");
      await expect(page.getByTestId("oeffnung-g")).toHaveAttribute("placeholder", "0,45");
      await page.getByTestId("oeffnung-absturzhoehe").fill("1");
      await page.getByTestId("oeffnung-absturzhoehe").press("Enter");
      await page.getByTestId("oeffnung-g").fill("0.3");
      await page.getByTestId("oeffnung-g").press("Enter");
      await expect.poll(async () => { const o = (await modellStand(page)).customWindows[0]; return `${o.absturzhoehe}|${o.g}`; }, { timeout: 15000 }).toBe("1|0.3");

      // ---- IFC: transom split, fall protection 1.00 m, glazing with origins ----
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Als IFC exportieren" }).click()]);
      const datei = path.join(ORDNER, "fenster-verglasung.ifc");
      await dl.saveAs(datei);
      const ifc = fs.readFileSync(datei, "utf8");
      const fenster = ifc.split("\n").filter((l) => l.includes("=IFCWINDOW(") && l.includes(".DOUBLE_PANEL_HORIZONTAL."));
      expect(fenster.length, "das raumhohe Fenster ist durch einen Riegel geteilt").toBe(1);
      expect(ifc).toMatch(/'Absturzsicherung_Hoehe',\$,IFCREAL\(1\./);
      expect(ifc).toMatch(/'g',\$,IFCNORMALISEDRATIOMEASURE\(0\.3/);
      expect(ifc).toMatch(/'g_Quelle',\$,IFCLABEL\('Fenster'\)/);
      expect(ifc).toMatch(/'Ug_Quelle',\$,IFCLABEL\('Projektvorgabe'\)/);

      // ---- floor plan: second glass line with the height ----
      await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
      await expect(page.locator('[data-bim-plan2d] [data-festverglasung="1.00"]').first()).toBeAttached({ timeout: 15000 });
      await page.screenshot({ path: path.join(ORDNER, "grundriss.png") });

      // ---- persisted after "Speichern" ----
      expect(await speichernUndWarten(page)).toBe("gespeichert");
      await expect.poll(async () => {
        const g = (await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json())[0];
        return `${g.verglasung?.ug}|${g.customWindows?.[0]?.absturzhoehe}|${g.customWindows?.[0]?.g}`;
      }, { timeout: 20000 }).toBe("0.5|1|0.3");

      expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
    } finally {
      if (id) {
        for (const m of await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json()) await request.delete(`/api/entities/BimModel/${m.id}`);
        await request.delete(`/api/entities/Project/${id}`);
      }
    }
  });
});
