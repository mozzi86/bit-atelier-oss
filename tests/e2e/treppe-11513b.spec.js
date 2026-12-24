// 115-13 Teil 2 / 108-07 im echten Browser: Treppenwerkzeug, viertelgewendelte Treppe, Geländer, Treppe im Schnitt.
// Eigenes neutrales Projekt per API (2 Geschosse à 2,80 m, keine Treppe), am Ende gelöscht; das Testhaus wird nicht berührt.
//   (1) Grundriss EG: Werkzeug „Treppe“, Art „viertelgewendelt“ gewählt, Klick Antritt, Klick in Laufrichtung → die Treppe ist angelegt
//       und gewählt, der Inspektor zeigt die gewendelte Art und „Auftritt innen“.
//   (2) Geländer „beidseitig“ im Inspektor, Speichern schreibt art "gewendelt_viertel" und gelaender "beide".
//   (3) Grundriss EG: „auf“ und „16 Stg 17,5/28,0“; OG: „ab“.
//   (4) Schnitt: die Treppe erscheint (geschnitten, mit Handlauf).
//   (5) Konsole ohne Fehler und Warnungen (außer den bekannten Offline-/WebGL-Meldungen).
import { test, expect } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";
import { speichernUndWarten } from "./fixtures/entwurf.js";
import { geschossWaehlen } from "./fixtures/studioLeiste.js";

const NAME = "E2E Treppe 11513b";
const RECHT = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ z0, /** @type {number} */ z1) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];

/** Removes projects of earlier runs with their records. @param {any} request */
async function altWeg(request) {
  for (const alt of await (await request.get(`/api/entities/Project?name=${encodeURIComponent(NAME)}`)).json()) {
    for (const m of await (await request.get(`/api/entities/BimModel?project_id=${alt.id}`)).json()) await request.delete(`/api/entities/BimModel/${m.id}`);
    await request.delete(`/api/entities/Project/${alt.id}`);
  }
}

test("115-13b/108-07: Treppe zeichnen (gewendelt), Geländer, Grundriss und Schnitt", async ({ page, request }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await altWeg(request);
  const id = (await (await request.post("/api/entities/Project", { data: { name: NAME, build_kind: "neubau", status: "concept" } })).json()).id;
  await request.post("/api/entities/BimModel", { data: {
    project_id: id, storeys: 2, storeyHeight: 2.8,
    customZones: [{ points: RECHT(-5, 5, -4, 4), level: 0, name: "Diele", _idx: 1 }],
  } });
  const gespeichert = async () => (await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json())[0];
  try {
    await nurLocalhost(page);
    /** @type {string[]} */
    const warnungen = [];
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
    await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=bim`);
    await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle), null, { timeout: 60000 });
    await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
    const geschoss = (/** @type {string} */ lvl) => geschossWaehlen(page, lvl); // 115-09: storey strip
    const symbolText = (/** @type {string} */ t) => page.locator("[data-treppe] text", { hasText: new RegExp(`^${t}$`) });
    await geschoss("0");

    // (1) the stair tool: type, antritt, direction
    await page.getByRole("button", { name: "Treppe", exact: true }).click();
    await page.getByTestId("treppe-werkzeug-art").selectOption("gewendelt_viertel");
    const plan = page.locator("svg").filter({ has: page.locator("[data-zone]") }).first();
    const box = /** @type {{x: number, y: number, width: number, height: number}} */ (await plan.boundingBox());
    const mx = box.x + box.width / 2, my = box.y + box.height / 2;
    await page.mouse.click(mx - 120, my);
    await page.mouse.click(mx + 60, my);
    await expect(page.locator("[data-treppe]")).toHaveCount(1, { timeout: 15000 });
    await expect(page.getByTestId("treppe-art-gewendelt_viertel")).toHaveAttribute("aria-checked", "true", { timeout: 30000 });
    await expect(page.getByTestId("treppe-innen")).toContainText("cm");

    // (2) railing on both sides, then save
    await page.getByTestId("treppe-gelaender").selectOption("beide");
    await expect(page.getByTestId("treppe-fuellung")).toBeVisible();
    expect(await speichernUndWarten(page)).toBe("gespeichert");
    await expect.poll(async () => ((await gespeichert()).customStairs || []).map((/** @type {any} */ t) => `${t.art}/${t.gelaender}/${t.richtung_grad}`),
      { timeout: 20000, message: "Speichern schreibt Art, Geländer und die gefangene Richtung" }).toEqual(["gewendelt_viertel/beide/0"]);

    // (3) plan symbols in both storeys
    await expect(symbolText("auf")).toHaveCount(1, { timeout: 15000 });
    await expect(symbolText("16 Stg 17,5/28,0")).toHaveCount(1);
    await geschoss("1");
    await expect(symbolText("ab")).toHaveCount(1, { timeout: 15000 });
    await geschoss("0");

    // (4) the section shows the stair
    await page.getByRole("button", { name: "Schnitt", exact: true }).click();
    await expect(page.locator("[data-treppe-schnitt]")).toHaveCount(1, { timeout: 30000 });
    await expect(page.locator("[data-treppe-schnitt] path[data-treppe-teil]").first()).toBeAttached();
    await expect(page.locator("[data-handlauf]").first()).toBeAttached();
    await page.screenshot({ path: "test-results/treppe-11513b-schnitt.png" });

    // (5) console clean
    expect(warnungen, warnungen.join("\n")).toEqual([]);
  } finally {
    await altWeg(request);
  }
});
