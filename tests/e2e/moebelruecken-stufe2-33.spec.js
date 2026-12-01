// Work plan 3.3 (W-1118-22 stage 2): the client changes furniture size through the bar at the piece, snaps to a neighbouring
// piece, sees a collision in red while dragging — in the plan of the office preview — and moves furniture in 3D inside the GLB
// the BIM studio wrote ("Ansicht als Bauherr"). Nothing is sent and the stored design record stays untouched.
// Data: own Project, BimModel and BuildingComplex with one room (5 × 4 m), a washbasin 80 at the top wall, a desk in the middle
// and a wardrobe at the right; created at the start and removed in finally (incl. the local GLB blob). Touches no Testhaus.
import { test, expect, request } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";

const API = `http://localhost:${Number(process.env.API_PORT) || 3001}/api/`;
const MARKE = "TW33-Musterhaus";
const GUID = "E2EMoebelRaum000000033"; // 22 characters, like an IFC GUID
const ARTEN = ["BauherrMoeblierung", "BauherrModell", "BauherrProjekt", "BauherrRueckmeldung"];
const MOEBEL = [
  { id: "w1", typ: "waschtisch_80", x: 1, y: 0.3, rot: 0 }, // 0.80 × 0.55, back edge on the wall y = 0 (box y 0.025…0.575)
  { id: "d1", typ: "schreibtisch", x: 2.5, y: 2, rot: 0 }, // 1.60 × 0.80
  { id: "k1", typ: "schrank_100", x: 4.5, y: 3.5, rot: 0 },
];

/** @param {import("@playwright/test").APIRequestContext} api */
async function resteLoeschen(api) {
  const projekte = await (await api.get("entities/Project")).json();
  const ids = new Set((Array.isArray(projekte) ? projekte : []).filter((p) => JSON.stringify(p).includes(MARKE)).map((p) => p.id));
  for (const e of ["BimModel", "BuildingComplex", ...ARTEN, "Project"]) {
    const alle = await (await api.get(`entities/${e}`)).json();
    for (const r of Array.isArray(alle) ? alle : []) {
      if (!(ids.has(r.project_id) || (e === "Project" && ids.has(r.id)))) continue;
      if (e === "BimModel") await api.delete(`blobs/bauherr-${String(r.id).replace(/[^A-Za-z0-9_-]/g, "-")}-modell-glb`);
      await api.delete(`entities/${e}/${r.id}`);
    }
  }
}

/** @param {import("@playwright/test").APIRequestContext} api */
async function projektAnlegen(api) {
  const anlegen = async (/** @type {string} */ e, /** @type {object} */ data) => { const r = await api.post(`entities/${e}`, { data }); expect(r.ok(), `${e} anlegen`).toBeTruthy(); return (await r.json()).id; };
  const pid = await anlegen("Project", { name: MARKE, status: "concept" });
  await anlegen("BimModel", { project_id: pid, name: `Modell ${MARKE}`, storeys: 1, storeyHeight: 3, dachform: "flach", parapet: { enabled: false, height: 0 },
    footprintM: [{ x: -0.3, z: -0.3 }, { x: 5.3, z: -0.3 }, { x: 5.3, z: 4.3 }, { x: -0.3, z: 4.3 }],
    customZones: [{ _idx: 1, guid: GUID, name: "Bad", level: 0, points: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 4 }, { x: 0, z: 4 }] }] });
  const bc = await anlegen("BuildingComplex", { project_id: pid, name: MARKE, moeblierung: { [`guid:${GUID}`]: MOEBEL } });
  return { pid, bc };
}

/** @param {import("@playwright/test").Page} page @param {string[]} meldungen */
function konsole(page, meldungen) {
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text())) meldungen.push(m.text()); });
  page.on("pageerror", (e) => meldungen.push(`pageerror ${e}`));
}

test("Stufe 2 im Grundriss: Größe über die Leiste, Einrasten am Nachbarmöbel, Kollision rot beim Ziehen", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const api = await request.newContext({ baseURL: API });
  await resteLoeschen(api);
  /** @type {string[]} */
  const meldungen = [];
  konsole(page, meldungen);
  try {
    const { pid, bc } = await projektAnlegen(api);
    await nurLocalhost(page);
    await page.setViewportSize({ width: 1400, height: 1000 });
    await page.addInitScript((id) => { try { localStorage.setItem("currentProjectId", id); } catch { /* storage blocked */ } }, pid);
    await page.goto("/Bauherrenzugang");
    await expect(page.locator("h1")).toHaveText("Bauherrenzugang");
    const zeile = page.getByTestId("bz-art-BauherrMoeblierung");
    await expect(zeile).toBeVisible({ timeout: 30000 });
    await zeile.getByRole("checkbox").nth(1).check();

    const vorschau = page.getByTestId("bz-vorschau");
    const plan = vorschau.getByTestId("bauherr-moebel-plan");
    await expect(plan).toBeVisible({ timeout: 30000 });
    await plan.scrollIntoViewIfNeeded();
    const stueck = (/** @type {string} */ id) => vorschau.locator(`[data-testid="bauherr-moebel"][data-id="${id}"]`);
    const lage = async (/** @type {string} */ id) => { const s = stueck(id); return { x: Number(await s.getAttribute("data-x")), y: Number(await s.getAttribute("data-y")), typ: await s.getAttribute("data-typ") }; };
    const pxJeM = await plan.evaluate((el) => /** @type {SVGSVGElement} */ (el).getScreenCTM()?.a || 0);
    expect(pxJeM).toBeGreaterThan(20);

    // 1. tap the washbasin: the bar shows turn, smaller / size / larger; "+" gives "Waschtisch 100", the back edge stays on the wall
    const wb = stueck("w1");
    const b0 = await wb.boundingBox();
    if (!b0) throw new Error("Waschtisch nicht sichtbar");
    await page.mouse.click(b0.x + b0.width / 2, b0.y + b0.height / 2);
    const leiste = vorschau.getByTestId("bauherr-moebel-leiste");
    await expect(leiste).toBeVisible();
    await expect(leiste.getByTestId("bauherr-leiste-groesse")).toHaveText("Waschtisch 80");
    await expect(leiste.getByTestId("bauherr-leiste-kleiner")).toBeEnabled();
    await leiste.getByTestId("bauherr-leiste-groesser").click();
    await expect(leiste.getByTestId("bauherr-leiste-groesse")).toHaveAttribute("data-typ", "waschtisch_100");
    expect(await lage("w1")).toEqual({ x: 1, y: 0.3, typ: "waschtisch_100" }); // same depth 0.55: back edge stays at y 0.025
    // the bar stays inside the plan
    const lb = await leiste.boundingBox(), pb = await plan.boundingBox();
    expect(lb && pb && lb.x >= pb.x - 1 && lb.x + lb.width <= pb.x + pb.width + 1).toBe(true);
    await expect(vorschau.getByTestId("bauherr-moebel-anzahl")).toHaveAttribute("data-anzahl", "1");
    await vorschau.screenshot({ path: testInfo.outputPath("leiste-groesse.png") });
    await vorschau.getByTestId("bauherr-moebel-undo").click();
    expect((await lage("w1")).typ).toBe("waschtisch_80");

    // 2. drag the desk up next to the wardrobe's left side: pulled flush (wardrobe box x 4.0…5.0 → desk centre 3.2)
    const ziehen = async (/** @type {string} */ id, /** @type {number} */ dxM, /** @type {number} */ dyM, /** @type {(() => Promise<void>)|null} */ mitten = null) => {
      const b = await stueck(id).boundingBox();
      if (!b) throw new Error(`${id} nicht sichtbar`);
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + dxM * pxJeM, y + dyM * pxJeM, { steps: 12 });
      if (mitten) await mitten();
      await page.mouse.up();
    };
    const schrankBox = await stueck("k1").locator("rect").boundingBox();
    const schrankT = schrankBox ? schrankBox.height / pxJeM : 0; // depth of schrank_100 from the drawing
    await ziehen("d1", 3.15 - 2.5, (3.5 - schrankT / 2 + 0.2) - 2);
    expect((await lage("d1")).x).toBe(3.2);

    // 3. drag the desk onto the washbasin: piece and movement area red while it collides, both gone after letting go, the
    //    overlap is reported
    const flaeche = vorschau.getByTestId("bauherr-moebel-flaeche");
    await ziehen("d1", 1.2 - 3.2, 0.8 - (await lage("d1")).y, async () => {
      await expect(stueck("d1")).toHaveAttribute("data-kollision", "1");
      await expect(flaeche.first()).toBeVisible();
      await expect(vorschau.locator('[data-testid="bauherr-moebel-flaeche"][data-kollision="1"]').first()).toBeVisible();
      await vorschau.screenshot({ path: testInfo.outputPath("kollision-beim-ziehen.png") });
    });
    await expect(stueck("d1")).not.toHaveAttribute("data-kollision", "1");
    await expect(flaeche).toHaveCount(0);
    await expect(vorschau.getByText("Einige Möbel überlappen sich.")).toBeVisible();

    // preview: nothing sent, nothing stored
    await expect(vorschau.getByTestId("bauherr-moebel-senden")).toBeDisabled();
    const gespeichert = await (await api.get(`entities/BuildingComplex/${bc}`)).json();
    expect(gespeichert.moeblierung[`guid:${GUID}`]).toEqual(MOEBEL);
    expect((await (await api.get("entities/BauherrRueckmeldung")).json()).filter((/** @type {any} */ r) => r.project_id === pid)).toEqual([]);
    expect(meldungen, meldungen.join("\n")).toEqual([]);
  } finally {
    await resteLoeschen(api);
    await api.dispose();
  }
});

test("Stufe 2 in 3D: die Möbel stehen in der Studio-Datei und lassen sich dort ziehen", async ({ page }, testInfo) => {
  test.setTimeout(300000); // one BIM studio load writes the GLB
  const api = await request.newContext({ baseURL: API });
  await resteLoeschen(api);
  /** @type {string[]} */
  const meldungen = [];
  konsole(page, meldungen);
  try {
    const { pid, bc } = await projektAnlegen(api);
    await nurLocalhost(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript((id) => { try { localStorage.setItem("currentProjectId", id); } catch { /* storage blocked */ } }, pid);
    await page.goto("/Bauherrenzugang");
    await expect(page.locator("h1")).toHaveText("Bauherrenzugang");
    await expect(page.getByTestId("bz-art-BauherrMoeblierung")).toBeVisible({ timeout: 30000 });
    await page.getByTestId("bz-art-BauherrMoeblierung").getByRole("checkbox").nth(1).check();
    await page.getByTestId("bz-art-BauherrModell").getByRole("checkbox").first().check();
    await page.getByTestId("bz-freigeben").click();
    await expect(page.getByRole("button", { name: "Zurücknehmen" })).toHaveCount(2, { timeout: 30000 });

    // the studio writes the client's GLB from its own scene (110-05)
    await page.goto("/ComplexDesigner?tab=bim");
    await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 90000 });
    await expect.poll(async () => {
      const zeilen = await (await api.get(`entities/BauherrModell?project_id=${pid}`)).json();
      return (Array.isArray(zeilen) ? zeilen : []).some((z) => z.freigegeben === true && typeof z.datei === "string" && z.datei.endsWith(".glb"));
    }, { timeout: 120000, message: "Studio schreibt die 3D-Datei für den Bauherrn" }).toBe(true);

    await page.goto("/Bauherrenzugang");
    await expect(page.locator("h1")).toHaveText("Bauherrenzugang");
    await page.getByTestId("ansicht-als").selectOption("__bauherr__");
    const portal = page.getByTestId("bauherrportal");
    await expect(portal.getByTestId("bauherr-moebel-plan")).toBeVisible({ timeout: 30000 });
    await portal.getByTestId("bauherr-moebel-ansicht-3d").click();
    const drei = portal.getByTestId("bauherr-moebel-3d");
    await expect(drei).toHaveAttribute("data-stand", "bereit", { timeout: 30000 });
    const leinwand = drei.locator("canvas");
    await expect(leinwand).toBeVisible();
    await leinwand.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300); // one frame after fitting the camera

    // the camera looks at the middle of the room — the desk stands there: press, drag to the right, let go
    const b = await leinwand.boundingBox();
    if (!b) throw new Error("3D-Fläche nicht sichtbar");
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down();
    await page.mouse.move(cx + 60, cy, { steps: 10 }); await page.mouse.up();
    await expect(portal.getByTestId("bauherr-moebel-anzahl")).toHaveAttribute("data-anzahl", "1");
    await expect(portal.getByTestId("bauherr-moebel-anzahl")).toContainText("Schreibtisch");
    // the bar above the view offers turning for the picked desk
    await expect(portal.getByTestId("bauherr-moebel-leiste").getByTestId("bauherr-leiste-drehen")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("moebel-3d.png") });

    // back in the plan the desk stands somewhere else, still in its room
    await portal.getByTestId("bauherr-moebel-ansicht-plan").click();
    const tisch = portal.locator('[data-testid="bauherr-moebel"][data-id="d1"]');
    await expect(tisch).toBeVisible();
    const x = Number(await tisch.getAttribute("data-x")), y = Number(await tisch.getAttribute("data-y"));
    expect(x !== 2.5 || y !== 2, `Schreibtisch bewegt (${x}/${y})`).toBe(true);
    expect(x).toBeGreaterThanOrEqual(0.8); expect(x).toBeLessThanOrEqual(4.2);
    await portal.getByTestId("bauherr-moebel-undo").click();
    expect([Number(await tisch.getAttribute("data-x")), Number(await tisch.getAttribute("data-y"))]).toEqual([2.5, 2]);

    await page.getByTestId("bauherr-vorschau-ende").click();
    const gespeichert = await (await api.get(`entities/BuildingComplex/${bc}`)).json();
    expect(gespeichert.moeblierung[`guid:${GUID}`]).toEqual(MOEBEL);
    expect(meldungen, meldungen.join("\n")).toEqual([]);
  } finally {
    await resteLoeschen(api);
    await api.dispose();
  }
});
