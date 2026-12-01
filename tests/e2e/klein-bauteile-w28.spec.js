// Headless proof of work plan 2.8 (block 2, small items) end to end in the BIM studio, own project, far from the hull (x 40 … 46 m):
//  - W-1118-09 passage: an opening without a filling on the floor shows reveals and a dashed lintel in the plan
//  - W-1118-08 shelf wall 0.70 m: drawn as a view line (below the 1.10 m cut plane)
//  - W-1118-07 chimney (expose_layer.kamin): in the plan of its storeys, in the section, as IfcChimney in the IFC
//  - W-1118-26 window-area proof: 1.00 m² window for a 24 m² living room (needs 3.00 m²) → warning in the stamp and the inspector
//  - W-1118-12 underfloor heating: set in the inspector, reaches the model, the IFC space and the saved record
import { test, expect } from "./fixtures/base.js";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { speichernUndWarten } from "./fixtures/entwurf.js";
import fs from "node:fs";
import path from "node:path";

const NAME = "E2E Kleine Bauteile 2.8";
const ORDNER = path.join("test-results", "klein-bauteile-w28");

const hook = (page, name, ...args) => page.evaluate(([n, a]) => /** @type {any} */ (window).__bitZeigen.bimAenderung[n](...a), [name, args]);
const modellStand = (page) => hook(page, "modell");

test.describe("2.8 Durchgang, Vorwand, Kamin, Fensterflächen-Nachweis, Fußbodenheizung", () => {
  test.setTimeout(240000);

  test("Grundriss, Schnitt, Inspektor, IFC, Speichern", async ({ page, request }) => {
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
        customWalls: [
          { a: { x: 40, z: -5 }, b: { x: 46, z: -5 }, level: 0, thickness: 0.3, height: 3, _idx: 1 },
          { a: { x: 40.5, z: -2 }, b: { x: 42.5, z: -2 }, level: 0, thickness: 0.1, height: 0.7, oberkante_bezug: "absolut", _idx: 2 },
        ],
        customWindows: [
          { kind: "window", typeId: "standard", wallIdx: 1, u: 1.5, width: 1, height: 1, sill: 0.9, _idx: 3 },
          { kind: "oeffnung", typeId: "oeffnung", wallIdx: 1, u: 4.5, _idx: 4 },
        ],
        customZones: [{ name: "Wohnen", level: 0, points: [{ x: 40, z: -5 }, { x: 46, z: -5 }, { x: 46, z: -1 }, { x: 40, z: -1 }], _idx: 5 }],
        expose_layer: { kamin: { x: 45, z: -3, b_m: 0.4, t_m: 0.4, ueber_first_m: 0.8 } },
      } });

      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });

      // ---- floor plan: passage, shelf wall, chimney, window-area warning in the stamp ----
      await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
      const plan = page.locator("[data-bim-plan2d]");
      await expect(plan.locator('[data-durchgang="1"]').first()).toBeAttached({ timeout: 20000 });
      await expect(plan.locator('[data-durchgang="1"] [data-sturz]')).toHaveCount(2);
      await expect(plan.locator('[data-vorwand="ansicht"]')).toHaveCount(1);
      await expect(plan.locator('[data-kamin="0"] [data-kamin-zug]')).toHaveCount(1);
      await expect(plan.locator('[data-fenster-nachweis="warn"]')).toHaveCount(1);
      await page.screenshot({ path: path.join(ORDNER, "grundriss.png") });

      // ---- inspector: proof 1.00 < 3.00 m², underfloor heating set ----
      await hook(page, "raumWaehlen", 5);
      await expect(page.getByTestId("raum-fenster")).toHaveAttribute("data-status", "warn", { timeout: 15000 });
      await expect(page.getByTestId("raum-fenster")).toContainText("1.00 m² < 3.00 m²");
      await page.getByTestId("raum-fbh").selectOption("ja");
      await expect.poll(async () => (await modellStand(page)).customZones[0].fussbodenheizung, { timeout: 15000 }).toBe(true);

      // ---- section: the chimney shaft (beside the plane z = 0 → in elevation) ----
      await page.getByRole("button", { name: "Ansicht Schnitt" }).click();
      await expect(page.locator('[data-bim-plan2d] [data-kamin-schnitt="0"]')).toBeAttached({ timeout: 15000 });
      await page.screenshot({ path: path.join(ORDNER, "schnitt.png") });

      // ---- IFC: chimney and the room's underfloor heating ----
      const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Als IFC exportieren" }).click()]);
      const datei = path.join(ORDNER, "klein-bauteile.ifc");
      await dl.saveAs(datei);
      const ifc = fs.readFileSync(datei, "utf8");
      expect((ifc.match(/=IFCCHIMNEY\(/g) || []).length).toBe(1);
      expect(ifc).toMatch(/'Fussbodenheizung',\$,IFCBOOLEAN\(\.T\.\)/);

      // ---- persisted after "Speichern" ----
      expect(await speichernUndWarten(page)).toBe("gespeichert");
      await expect.poll(async () => {
        const g = (await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json())[0];
        return `${g.customZones?.[0]?.fussbodenheizung}|${g.expose_layer?.kamin?.x}`;
      }, { timeout: 20000 }).toBe("true|45");

      expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
    } finally {
      if (id) {
        for (const m of await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json()) await request.delete(`/api/entities/BimModel/${m.id}`);
        await request.delete(`/api/entities/Project/${id}`);
      }
    }
  });
});
