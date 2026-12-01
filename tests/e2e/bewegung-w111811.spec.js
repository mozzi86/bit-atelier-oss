// W-1118-11 (work plan 3.2) in the real browser (Innenausbau, storey plan): a WC placed in a bathroom shows its own movement area
// (DIN 18022: 0,75 m deep), the level "Rollstuhlgerecht" (DIN 18040-2) makes it 1,50 m and is stored in the project
// (complexData.bewegung_stufe), the switch hides the areas, a WC pushed against the side wall gets the side-distance warning, and
// the BIM studio opens with the layer "Bewegungsflächen" without console errors.
// Own neutral project per API (one bathroom with a stored GUID, BuildingComplex with name + location so the autosave runs).
import { test, expect } from "./fixtures/base.js";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";

const NAME = "E2E Bewegungsflächen W-1118-11";
const G_BAD = "0raumBadE2EW1118110001"; // stored GUID, 22 characters like guidsAnheften pins them
const BAD = [{ x: 1, z: 1 }, { x: 4, z: 1 }, { x: 4, z: 4 }, { x: 1, z: 4 }];

/** Removes projects of earlier runs with their records. @param {any} request @param {string} name */
async function altWeg(request, name) {
  for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(name)}`)).json()) {
    for (const m of await (await request.get(`/api/entities/BimModel?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BimModel/${m.id}`);
    for (const c of await (await request.get(`/api/entities/BuildingComplex?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BuildingComplex/${c.id}`);
    await request.delete(`/api/entities/Project/${alt.id}`);
  }
}

test("W-1118-11: Bewegungsfläche je Objekt, Stufe R gespeichert, Schalter, Abstandswarnung", async ({ page, request }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1500, height: 1100 });
  await altWeg(request, NAME);
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME, build_kind: "neubau", status: "concept" } })).json()).id;
  await request.post("/api/entities/BimModel", { data: { project_id: id, storeys: 1, storeyHeight: 3, customZones: [{ points: BAD, level: 0, name: "Bad", _idx: 1, guid: G_BAD }] } });
  // the WC stands with its left face 0,20 m from the wall x = 1 (DIN 18022 asks 0,25) — the warning must name it
  const bc = (await (await request.post("/api/entities/BuildingComplex", { data: {
    project_id: id, name: NAME, location: { lat: 49.45, lng: 11.07, address: "Musterstraße 1, Musterstadt" },
    moeblierung: { [`guid:${G_BAD}`]: [{ id: "wc1", typ: "wc_becken", x: 1.4, y: 1.3, rot: 0 }] },
  } })).json()).id;
  const komplex = async () => /** @type {any} */ (await (await request.get(`/api/entities/BuildingComplex/${bc}`)).json());
  try {
    await nurLocalhost(page);
    /** @type {string[]} */
    const warnungen = [];
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/WebGL|GPU stall|maplibre|tile|Failed to load resource|Style is not done loading/i.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => { if (!/WebGL|THREE|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });

    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=interiors`);
    const plan = page.getByTestId("moeblierungs-plan");
    await expect(plan).toBeVisible({ timeout: 60000 });
    const band = plan.locator('[data-bewegung][data-item="wc1"]');
    await expect(band).toHaveCount(1);
    await expect(band).toHaveAttribute("data-tiefe", "0.75");
    await expect(band).toHaveAttribute("data-seite", "vorn");
    // DIN 18022 side distance: warning row, piece marked
    await expect(page.getByTestId("mp-warnungen")).toContainText("seitlichen Wandabstand");
    await expect(plan.locator('[data-testid="mp-item"][data-id="wc1"]')).toHaveAttribute("data-kollision", "1");

    // level R: 1,50 m square in front, two transfer areas beside the WC; stored in the project
    await page.getByTestId("mp-bewegung-stufe").selectOption("R");
    await expect(plan.locator('[data-bewegung][data-item="wc1"]')).toHaveCount(3);
    await expect(plan.locator('[data-bewegung][data-item="wc1"][data-seite="vorn"]')).toHaveAttribute("data-tiefe", "1.5");
    await expect.poll(async () => (await komplex()).bewegung_stufe, { timeout: 20000 }).toBe("R");

    // the switch hides the areas (the check and its warnings stay)
    await page.getByTestId("mp-bewegung-zeigen").uncheck();
    await expect(plan.locator("[data-bewegung]")).toHaveCount(0);
    await expect(page.getByTestId("mp-warnungen")).toBeVisible();

    // the studio opens with the layer "Bewegungsflächen" — no console error
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=bim`);
    await expect(page.getByText("Bewegungsflächen", { exact: true }).first()).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);
    expect(warnungen).toEqual([]);
  } finally {
    await altWeg(request, NAME);
  }
});
