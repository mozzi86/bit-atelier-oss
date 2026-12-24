// Headless proof 115-05d (one undo history of the site data on the designer page), SVG site plan without a location:
//  - after the load the history is empty (no phantom step from loading or from derived values);
//  - dragging a block over many pointer moves is ONE step: one Strg+Z puts it back and the history is empty again;
//  - the hint names the step ("Rückgängig: Baukörper");
//  - the history outlives a change of the tab (the site plan is unmounted meanwhile): redo and undo still work;
//  - nothing is stored without "Speichern" (the site data is a draft, 115-05c).
//  - Massing-Studio: dragging a corner of the building envelope and pressing Strg+Z takes the ENVELOPE back and leaves the body alone
//    (before, the envelope's old outline went into the body's stack and Strg+Z replaced the body by it).
//  - map: dragging a plot corner marker is ONE step, Strg+Z puts it back, Strg+Y repeats it;
//  - save: the history survives "Speichern" and a foreign state outside the site group (409 merge → rebase, before: cleared);
//    Strg+Z after it makes the site draft unsaved again, the record keeps the saved state until the next "Speichern";
//  - typing "123" into the north angle field is ONE step until the field loses focus (input group).
// Own projects, created and removed by the tests.
import { test, expect } from "./fixtures/base.js";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { speichernUndWarten } from "./fixtures/entwurf.js";

const NAME = "E2E Undo 11505d";
const PARZELLE = [{ x: 300, y: 200 }, { x: 900, y: 200 }, { x: 900, y: 600 }, { x: 300, y: 600 }];
// 16 × 8 px = 20 × 10 m at 1.25 m/px
const BLOECKE = [
  { id: "b1", x: 400, y: 300, width: 16, height: 8, floors: 3 },
  { id: "b2", x: 600, y: 300, width: 16, height: 8, floors: 3 },
];

test("115-05d Lageplan: Ziehen ist ein Schritt, der Verlauf überlebt den Reiterwechsel", async ({ page, request }) => {
  test.setTimeout(180000);
  for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(NAME)}`)).json()) {
    for (const c of await (await request.get(`/api/entities/BuildingComplex?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BuildingComplex/${c.id}`);
    await request.delete(`/api/entities/Project/${alt.id}`);
  }
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME, build_kind: "neubau", status: "concept" } })).json()).id;
  const bc = (await (await request.post("/api/entities/BuildingComplex", { data: { project_id: id, name: NAME,
    site_parcel: { id: "site_parcel_main", type: "site_boundary", assumed: false, source: "gezeichnet", m_per_px: 1.25, points: PARZELLE }, buildings: BLOECKE } })).json()).id;
  try {
    await nurLocalhost(page);
    /** @type {string[]} */
    const warnungen = [];
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/WebGL|GPU stall|maplibre|tile|Failed to load resource|Style is not done loading/i.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => warnungen.push(String(e)));
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=massing`);
    const plan = page.getByTestId("sd-plan");
    await plan.waitFor({ timeout: 60000 });
    await page.getByTestId("sd-modus-auswahl").click();
    const svg = plan.locator("svg").first();
    await svg.scrollIntoViewIfNeeded();
    const matrix = () => svg.evaluate((el) => { const c = /** @type {SVGSVGElement} */ (el).getScreenCTM(); return { a: c.a, d: c.d, e: c.e, f: c.f }; });
    const ziehen = async (/** @type {{x: number, y: number}} */ a, /** @type {{x: number, y: number}} */ b) => {
      const m = await matrix();
      await page.mouse.move(m.e + a.x * m.a, m.f + a.y * m.d); await page.mouse.down();
      await page.mouse.move(m.e + b.x * m.a, m.f + b.y * m.d, { steps: 12 }); await page.mouse.up();
    };
    const mitteX = async (/** @type {string} */ bid) => Number(String(await plan.locator(`[data-testid="sd-block"][data-id="${bid}"]`).getAttribute("data-mitte")).split(",")[0]);
    const undo = page.getByTestId("sd-undo"), redo = page.getByTestId("sd-redo");

    // loaded: nothing to undo
    await expect.poll(() => mitteX("b1")).toBe(510);
    await page.waitForTimeout(1500); // derived values (site area) have settled
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();

    // one drag over 12 pointer moves, Alt = no snapping: 40 px = 50 m
    await page.keyboard.down("Alt");
    await ziehen({ x: 408, y: 304 }, { x: 448, y: 304 });
    await page.keyboard.up("Alt");
    await expect.poll(() => mitteX("b1")).toBe(560);
    await expect(undo).toBeEnabled();
    await page.keyboard.press("Control+z");
    await expect.poll(() => mitteX("b1")).toBe(510);
    await expect(undo, "the whole drag was ONE step").toBeDisabled();
    await expect(page.getByText("Rückgängig: Baukörper")).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Control+y");
    await expect.poll(() => mitteX("b1")).toBe(560);

    // a second step, then leave the tab (the site plan is unmounted) and come back
    await page.keyboard.down("Alt");
    await ziehen({ x: 608, y: 304 }, { x: 608, y: 344 });
    await page.keyboard.up("Alt");
    await expect(undo).toBeEnabled();
    await page.getByRole("tab", { name: "Bauaufnahme", exact: true }).click();
    await expect(plan).toHaveCount(0, { timeout: 15000 });
    await page.getByRole("tab", { name: "Baufeld-Planung", exact: true }).click();
    await plan.waitFor({ timeout: 30000 });
    await expect.poll(() => mitteX("b1")).toBe(560);
    await expect(undo, "the history is still there").toBeEnabled();
    await undo.click();
    await undo.click();
    await expect.poll(() => mitteX("b1")).toBe(510);
    await expect(undo).toBeDisabled();
    await redo.click();
    await expect.poll(() => mitteX("b1")).toBe(560);

    // a draft until "Speichern": the stored record still has the blocks where they were
    const gespeichert = (await (await request.get(`/api/entities/BuildingComplex?project_id=${id}`)).json())[0];
    expect(gespeichert.buildings.map((/** @type {any} */ b) => b.x)).toEqual([400, 600]);
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  } finally {
    await request.delete(`/api/entities/BuildingComplex/${bc}`).catch(() => {});
    await request.delete(`/api/entities/Project/${id}`).catch(() => {});
  }
});

test("115-05d Massing-Studio: Strg+Z nach dem Ziehen des Baufelds nimmt das Baufeld zurück, nicht den Baukörper", async ({ page, request }) => {
  test.setTimeout(180000);
  const NAME2 = "E2E Undo 11505d Massing";
  for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(NAME2)}`)).json()) {
    for (const c of await (await request.get(`/api/entities/BuildingComplex?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BuildingComplex/${c.id}`);
    for (const c of await (await request.get(`/api/entities/BimModel?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BimModel/${c.id}`);
    await request.delete(`/api/entities/Project/${alt.id}`);
  }
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME2, build_kind: "neubau", status: "concept" } })).json()).id;
  const bc = (await (await request.post("/api/entities/BuildingComplex", { data: { project_id: id, name: NAME2,
    site_parcel: { id: "site_parcel_main", type: "site_boundary", assumed: false, source: "gezeichnet", m_per_px: 0.1, points: PARZELLE },
    designated_areas: [{ id: "bf1", type: "baufeld", name: "Baufeld", points: [{ x: 400, y: 280 }, { x: 800, y: 280 }, { x: 800, y: 520 }, { x: 400, y: 520 }] }] } })).json()).id;
  try {
    await nurLocalhost(page);
    /** @type {string[]} */
    const warnungen = [];
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/WebGL|GPU stall|maplibre|tile|Failed to load resource|Style is not done loading|wasm/i.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(String(e)); });
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME2)}&tab=massing`);
    await page.getByRole("tab", { name: "Massing-Studio", exact: true }).click();
    const koerper = page.locator('polygon[data-griff="flaeche"]');
    await expect(koerper).toBeVisible({ timeout: 60000 });
    await koerper.scrollIntoViewIfNeeded();
    const punkte = (/** @type {import("@playwright/test").Locator} */ l) => l.getAttribute("points");
    const koerperVorher = await punkte(koerper);
    const undo = page.getByTestId("ms-undo");
    await page.waitForTimeout(1500);
    await expect(undo, "nothing to undo after the load").toBeDisabled();

    await page.locator('[data-ebene="baufeld"]').click();
    const baufeld = page.locator('[data-ebene-aktiv="baufeld"]');
    await expect(baufeld).toHaveCount(1);
    const baufeldVorher = await punkte(baufeld);
    const ecke = page.locator('[data-griff="ecke"]').first();
    await ecke.evaluate(el => el.scrollIntoView({block:"center"}));
    const box = await ecke.boundingBox();
    if (!box) throw new Error("Eckgriff nicht sichtbar");
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await page.keyboard.down("Alt"); // no snapping
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + 40, cy + 30, { steps: 10 }); await page.mouse.up();
    await page.keyboard.up("Alt");
    await expect.poll(() => punkte(baufeld), { timeout: 10000 }).not.toBe(baufeldVorher);
    await expect(undo).toBeEnabled();
    await page.keyboard.press("Control+z");
    await expect.poll(() => punkte(baufeld), { timeout: 10000 }).toBe(baufeldVorher);
    await expect(undo, "one drag = one step").toBeDisabled();
    // the body is what it was
    await page.locator('[data-ebene="baukoerper"]').click();
    await expect(page.locator("[data-ebene-aktiv]")).toHaveCount(0);
    expect(await punkte(koerper)).toBe(koerperVorher);
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  } finally {
    for (const c of await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json().catch(() => [])) await request.delete(`/api/entities/BimModel/${c.id}`).catch(() => {});
    await request.delete(`/api/entities/BuildingComplex/${bc}`).catch(() => {});
    await request.delete(`/api/entities/Project/${id}`).catch(() => {});
  }
});

// ---- 115-05d rest: map, save with a foreign state, typing ----

/** Removes earlier runs' projects of this name with their records. @param {import("@playwright/test").APIRequestContext} request @param {string} name */
async function resteLoeschen(request, name) {
  for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(name)}`)).json()) {
    for (const art of ["BuildingComplex", "BimModel"]) {
      for (const c of await (await request.get(`/api/entities/${art}?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/${art}/${c.id}`);
    }
    await request.delete(`/api/entities/Project/${alt.id}`);
  }
}
/** @param {import("@playwright/test").APIRequestContext} request @param {string} id */
async function eigeneLoeschen(request, id) {
  for (const art of ["BimModel", "BuildingComplex"]) {
    for (const c of await (await request.get(`/api/entities/${art}?project_id=${id}`)).json().catch(() => [])) await request.delete(`/api/entities/${art}/${c.id}`).catch(() => {});
  }
  await request.delete(`/api/entities/Project/${id}`).catch(() => {});
}
/** Console errors / warnings and page errors outside the known offline noise. @param {import("@playwright/test").Page} page */
function wache(page) {
  /** @type {string[]} */
  const w = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/WebGL|GPU stall|maplibre|tile|Failed to load resource|Style is not done loading|wasm/i.test(m.text())) w.push(m.text()); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) w.push(String(e)); });
  return w;
}

test("115-05d Karte: eine Grundstücksecke ziehen ist ein Schritt, Strg+Z stellt her, Strg+Y wiederholt", async ({ page, request }) => {
  test.setTimeout(180000);
  const NAME3 = "E2E Undo 11505d Karte";
  await resteLoeschen(request, NAME3);
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME3, build_kind: "neubau", status: "concept" } })).json()).id;
  await request.post("/api/entities/BuildingComplex", { data: { project_id: id, name: NAME3,
    location: { lat: 49.4521, lng: 11.0767, address: "Musterstraße 1, Musterstadt" },
    site_parcel: { id: "site_parcel_main", type: "site_boundary", assumed: false, source: "gezeichnet", m_per_px: 1.25,
      points: [{ x: 360, y: 360 }, { x: 440, y: 360 }, { x: 440, y: 420 }, { x: 360, y: 420 }] } } });
  try {
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME3)}&tab=massing`);
    const plan = page.getByTestId("sd-plan");
    await plan.waitFor({ timeout: 60000 });
    await expect(plan.locator(".maplibregl-map[data-klick-bereit='1']")).toHaveCount(1, { timeout: 60000 });
    const ecken = plan.locator('[data-testid="sd-parcel-ecke"]');
    await expect(ecken).toHaveCount(4, { timeout: 30000 });
    await plan.locator("canvas.maplibregl-canvas").scrollIntoViewIfNeeded();
    const undo = page.getByTestId("sd-undo"), redo = page.getByTestId("sd-redo");
    await page.waitForTimeout(1500); // derived values (site area) have settled
    await expect(undo, "nothing to undo after the load").toBeDisabled();
    const lage = async () => { const b = /** @type {any} */ (await ecken.first().boundingBox()); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
    const nahe = async (/** @type {{x: number, y: number}} */ q, /** @type {number} */ tol) => { const p = await lage(); return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) <= tol; };
    const start = await lage();

    // one drag of the corner marker over 8 pointer moves (the map path commits on dragend)
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 40, start.y - 30, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => !(await nahe(start, 10)), { timeout: 10000 }).toBe(true);
    const gezogen = await lage();
    await expect(undo).toBeEnabled();
    await page.keyboard.press("Control+z");
    await expect.poll(() => nahe(start, 2), { timeout: 10000 }).toBe(true);
    await expect(undo, "the whole drag on the map was ONE step").toBeDisabled();
    await expect(page.getByText("Rückgängig: Grundstück")).toBeVisible({ timeout: 5000 });
    await page.keyboard.press("Control+y");
    await expect.poll(() => nahe(gezogen, 2), { timeout: 10000 }).toBe(true);
    await expect(redo).toBeDisabled();
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  } finally {
    await eigeneLoeschen(request, id);
  }
});

test("115-05d Speichern: der Verlauf überlebt Speichern und einen fremden Stand außerhalb der Lage; Strg+Z macht die Lage wieder ungespeichert", async ({ page, request }) => {
  test.setTimeout(180000);
  const NAME4 = "E2E Undo 11505d Speichern";
  await resteLoeschen(request, NAME4);
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME4, build_kind: "neubau", status: "concept" } })).json()).id;
  const bc = (await (await request.post("/api/entities/BuildingComplex", { data: { project_id: id, name: NAME4,
    site_parcel: { id: "site_parcel_main", type: "site_boundary", assumed: false, source: "gezeichnet", m_per_px: 1.25, points: PARZELLE }, buildings: BLOECKE } })).json()).id;
  try {
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME4)}&tab=massing`);
    const plan = page.getByTestId("sd-plan");
    await plan.waitFor({ timeout: 60000 });
    await page.getByTestId("sd-modus-auswahl").click();
    const svg = plan.locator("svg").first();
    await svg.scrollIntoViewIfNeeded();
    const m = await svg.evaluate((el) => { const c = /** @type {SVGSVGElement} */ (el).getScreenCTM(); return { a: c.a, d: c.d, e: c.e, f: c.f }; });
    const mitteX = async () => Number(String(await plan.locator('[data-testid="sd-block"][data-id="b1"]').getAttribute("data-mitte")).split(",")[0]);
    const gespeichertX = async () => (await (await request.get(`/api/entities/BuildingComplex/${bc}`)).json()).buildings.map((/** @type {any} */ b) => b.x);
    const status = page.getByTestId("entwurf-status");
    const undo = page.getByTestId("sd-undo");
    await expect.poll(mitteX).toBe(510);
    await page.waitForTimeout(1500);
    await expect(undo).toBeDisabled();

    await page.keyboard.down("Alt"); // no snapping: 40 px
    await page.mouse.move(m.e + 408 * m.a, m.f + 304 * m.d); await page.mouse.down();
    await page.mouse.move(m.e + 448 * m.a, m.f + 304 * m.d, { steps: 12 }); await page.mouse.up();
    await page.keyboard.up("Alt");
    await expect.poll(mitteX).toBe(560);
    await expect(status).toHaveAttribute("data-sauber", "0", { timeout: 10000 });

    // another writer stores a field outside the site group meanwhile: "Speichern" meets a 409, merges and takes it over (rebase)
    expect((await request.put(`/api/entities/BuildingComplex/${bc}`, { data: { e2e_notiz: "fremd" } })).ok()).toBe(true);
    await speichernUndWarten(page);
    await expect(status).toHaveAttribute("data-zustand", "gespeichert");
    await expect(status).toHaveAttribute("data-sauber", "1");
    expect(await gespeichertX()).toEqual([440, 600]);
    await expect(undo, "the history survived the save and the foreign state outside the site group").toBeEnabled();

    // Strg+Z across the save: the site draft is unsaved again, the stored record keeps the moved block until the next Speichern
    await undo.click();
    await expect.poll(mitteX).toBe(510);
    await expect(status).toHaveAttribute("data-sauber", "0", { timeout: 10000 });
    await page.waitForTimeout(1500);
    expect(await gespeichertX(), "stored until the next Speichern").toEqual([440, 600]);
    await speichernUndWarten(page);
    expect(await gespeichertX()).toEqual([400, 600]);
    const rec = await (await request.get(`/api/entities/BuildingComplex/${bc}`)).json();
    expect(rec.e2e_notiz, "the other writer's field stays").toBe("fremd");
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  } finally {
    await eigeneLoeschen(request, id);
  }
});

test("115-05d Tippen: eine Zahl in ein Feld der Lage ist ein Schritt bis zum Verlassen des Felds", async ({ page, request }) => {
  test.setTimeout(180000);
  const NAME5 = "E2E Undo 11505d Tippen";
  await resteLoeschen(request, NAME5);
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME5, build_kind: "neubau", status: "concept" } })).json()).id;
  // werkstatt_layer.nordwinkel null: the project's north angle (BuildingComplex.nordwinkel) is in force and editable (nordwinkelFuer)
  await request.post("/api/entities/BimModel", { data: { project_id: id, footprintM: [{ x: -6, z: -5 }, { x: 6, z: -5 }, { x: 6, z: 5 }, { x: -6, z: 5 }],
    storeys: 2, storeyHeight: 3, unit: "m", werkstatt_layer: { nordwinkel: null } } });
  await request.post("/api/entities/BuildingComplex", { data: { project_id: id, name: NAME5, nordwinkel: 0,
    site_parcel: { id: "site_parcel_main", type: "site_boundary", assumed: false, source: "gezeichnet", m_per_px: 0.1, points: PARZELLE },
    designated_areas: [{ id: "bf1", type: "baufeld", name: "Baufeld", points: [{ x: 400, y: 280 }, { x: 800, y: 280 }, { x: 800, y: 520 }, { x: 400, y: 520 }] }] } });
  try {
    await nurLocalhost(page);
    const warnungen = wache(page);
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME5)}&tab=massing`);
    await page.getByRole("tab", { name: "Massing-Studio", exact: true }).click();
    const nord = page.getByTestId("ms-nordwinkel");
    await expect(nord).toBeEnabled({ timeout: 60000 });
    const undo = page.getByTestId("ms-undo");
    await page.waitForTimeout(1500);
    await expect(undo, "nothing to undo after the load").toBeDisabled();
    const vorher = await nord.inputValue();

    // three keystrokes = three changes of the north angle = one step
    await nord.click();
    await nord.selectText();
    await nord.pressSequentially("123", { delay: 80 });
    await expect(nord).toHaveValue("123");
    await nord.press("Tab"); // the field loses focus: the input group is over
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(nord).toHaveValue(vorher);
    await expect(undo, "typing 123 was ONE step").toBeDisabled();

    // after leaving the field, typing into it again is a new step
    await page.keyboard.press("Control+y");
    await expect(nord).toHaveValue("123");
    await nord.click();
    await nord.selectText();
    await nord.pressSequentially("45", { delay: 80 });
    await nord.press("Tab");
    await undo.click();
    await expect(nord).toHaveValue("123");
    await expect(undo).toBeEnabled();
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  } finally {
    await eigeneLoeschen(request, id);
  }
});
