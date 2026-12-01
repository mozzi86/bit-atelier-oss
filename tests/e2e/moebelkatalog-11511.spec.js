// 115-11 in the real browser (Innenausbau, storey plan): the catalogue is grouped by room with the matching group first, every
// tile shows the plan symbol as preview, a placed washbasin 60 is swapped for the 100 a project needs (size variant, back edge
// at the wall), the piece is stored under the room GUID (W-1118-02) and the BIM studio opens with the furniture layer without
// console errors.
// Own neutral project per API (one bathroom with a stored GUID, BuildingComplex with name + location so the autosave runs).
import { test, expect } from "./fixtures/base.js";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";

const NAME = "E2E Möbelkatalog 115-11";
const G_BAD = "0raumBadE2E11511000001"; // stored GUID, 22 characters like guidsAnheften pins them
const BAD = [{ x: 1, z: 1 }, { x: 4, z: 1 }, { x: 4, z: 4 }, { x: 1, z: 4 }];

/** Removes projects of earlier runs with their records. @param {any} request @param {string} name */
async function altWeg(request, name) {
  for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(name)}`)).json()) {
    for (const m of await (await request.get(`/api/entities/BimModel?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BimModel/${m.id}`);
    for (const c of await (await request.get(`/api/entities/BuildingComplex?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BuildingComplex/${c.id}`);
    await request.delete(`/api/entities/Project/${alt.id}`);
  }
}

test("115-11: Raumkatalog mit Vorschau, Waschtisch 60 → 100 über die Größe, Möbel unter der Raum-GUID", async ({ page, request }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1500, height: 1100 });
  await altWeg(request, NAME);
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME, build_kind: "neubau", status: "concept" } })).json()).id;
  await request.post("/api/entities/BimModel", { data: { project_id: id, storeys: 1, storeyHeight: 3, customZones: [{ points: BAD, level: 0, name: "Bad", _idx: 1, guid: G_BAD }] } });
  const bc = (await (await request.post("/api/entities/BuildingComplex", { data: {
    project_id: id, name: NAME, location: { lat: 49.45, lng: 11.07, address: "Musterstraße 1, Musterstadt" }, moeblierung: {},
  } })).json()).id;
  const komplex = async () => /** @type {any} */ (await (await request.get(`/api/entities/BuildingComplex/${bc}`)).json());
  try {
    await nurLocalhost(page);
    /** @type {string[]} */
    const warnungen = [];
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/WebGL|GPU stall|maplibre|tile|Failed to load resource|Style is not done loading/i.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => { if (!/WebGL|THREE|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });

    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=interiors`);
    await expect(page.getByTestId("moeblierungs-plan")).toBeVisible({ timeout: 60000 });
    const plan = page.getByTestId("moeblierungs-plan");
    await plan.locator(`[data-testid="mp-raum"][data-key="guid:${G_BAD}"]`).click();

    // the bathroom group comes first, the tiles carry the plan symbol as preview
    const kachel = plan.locator('[data-katalog-typ="waschtisch"]');
    await expect(kachel.locator('svg[data-moebel-symbol="waschtisch"]')).toHaveCount(1);
    await expect(plan.locator("[data-katalog-typ]").first()).toHaveAttribute("data-katalog-typ", "waschtisch");
    await expect(plan.locator('[data-katalog-typ="kachelofen"]')).toHaveCount(1); // living types are offered, not only office
    await page.getByRole("button", { name: "Waschtisch", exact: true }).click();

    const stueck = plan.locator('[data-testid="mp-item"][data-typ^="waschtisch"]');
    await expect(stueck).toHaveAttribute("data-key", `guid:${G_BAD}`);
    await expect(stueck).toHaveAttribute("data-breite-m", "0.6");
    await expect(stueck.locator('[data-moebel-symbol="waschtisch"]')).toHaveCount(1); // symbol in the plan

    // size variant: 60 → 100; the piece keeps its id and stays in the room
    const itemId = await stueck.getAttribute("data-id");
    await page.getByTestId("mp-variante").selectOption("waschtisch_100");
    await expect(stueck).toHaveAttribute("data-typ", "waschtisch_100");
    await expect(stueck).toHaveAttribute("data-breite-m", "1");
    await expect.poll(async () => ((await komplex()).moeblierung || {})[`guid:${G_BAD}`]?.map((/** @type {any} */ i) => `${i.id}:${i.typ}`), { timeout: 20000 })
      .toEqual([`${itemId}:waschtisch_100`]);

    // the studio opens with the furniture layer (3D bodies load on demand) — no console error
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=bim`);
    await expect(page.getByText("Möblierung", { exact: true }).first()).toBeVisible({ timeout: 60000 });
    await page.waitForTimeout(2000);
    expect(warnungen).toEqual([]);
  } finally {
    await altWeg(request, NAME);
  }
});
