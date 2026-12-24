// kosten-brille.spec.js — the cost lens of the BIM studio's 3D view (user 23.12.2026, wishes W-1223-05/06): switching the lens on
// shows the legend with the sums of the cost estimate, the amount lies on the element as a pattern, the selected element names its
// amount, cost group and BoQ position, and a project without a priced BoQ gets a plain hint instead of empty colours.
//
// Data: projects of its own (never the "Review Testhaus"), created through the local API. Cleanup deletes ONLY the ids this run
// created itself and remembered — never by name or mark, so a foreign project that happens to carry the same name or the same mark
// is not touched, and leftovers of an aborted earlier run are not searched for (in the throwaway data folder of an E2E run they go
// with the folder). Every project name carries the id of the run, so a run never meets the project of another. The server deletes
// one record per request and nothing cascades (routes.js → db.remove), so a deleted project would leave what still hangs on it
// orphaned. Fail-closed: the project record itself is deleted ONLY in a data set that is provably a throwaway test folder
// (isoliert() below) and only when nothing unknown hangs on it; in any other data set the project stays (empty, with the run id in
// its name) — a list of record kinds cannot prove that nothing else refers to it. Every delete answer is checked. The last test
// of this file proves these limits with records of its own. Network: localhost only.
//
// The numbers, by hand (rates: reserve 10 %, general contractor 12 %, VAT 19 %; no escalation):
//   01.01 Außenwand   KG 331  216 m² × 100 € = 21.600 € net → 25.704,00 € gross, on the hull walls (2 storeys × 36 m × 3 m)
//   02.01 Innenwand   KG 341   10 m² × 100 € =  1.000 € net →  1.190,00 € gross, on the one drawn wall
//   00.01 Baustelle   KG 391    1 psch       =  2.000 € net →  2.380,00 € gross, on no element
//   BoQ 24.600 · reserve 2.460 · surcharge 2.952 · net 30.012 · gross 35.714,28
//   on elements 26.894,00 · not attributable 2.380 + 2.927,40 + 3.512,88 = 8.820,28

import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";

/** Id of this run, part of every project name it creates. */
const LAUF = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const NAME = `E2E Kosten-Brille ${LAUF}`;
const NAME_LEER = `E2E Kosten-Brille ohne LV ${LAUF}`;
const NAME_FLAECHE = `E2E Kosten-Brille 3D-Fläche ${LAUF}`;
/** A label for people who find such a project later. Never a criterion for deleting anything. */
const PROJEKT_MARKE = "kosten-brille.spec.js";
const WAND_GUID = "KostenWand1223abcdefgh"; // 22 characters: a stored GUID wins over the derived one

/** Console watch: only known headless WebGL / offline messages are tolerated, everything else fails the test. */
function wache(page) {
  const warnungen = [];
  page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text()) && !/GPU stall|WebGL|wasm/i.test(m.text())) warnungen.push(m.text()); });
  page.on("pageerror", (e) => { if (!/Error creating WebGL context|getUniforms/i.test(String(e.stack || e))) warnungen.push(`pageerror ${e}`); });
  return warnungen;
}

/**
 * Visual check on request: with KOSTEN_BILD_ORDNER set (an existing folder), the run saves pictures of the lens and every console
 * message unfiltered — the console watch above tolerates WebGL messages, a shader error of the pattern would hide behind it.
 */
const BILD_ORDNER = process.env.KOSTEN_BILD_ORDNER || "";
const bild = async (page, name) => { if (BILD_ORDNER) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(BILD_ORDNER, `${name}.png`) }); } };

/**
 * Evidence on request (KOSTEN_BILD_ORDNER): what the scene and the legend say at this moment — per mesh key its amount and whether
 * the mesh is visible, the rows of the legend as shown, and the state of the construction-date filter. Written as JSON beside the pictures.
 */
async function beleg(page, name) {
  if (!BILD_ORDNER) return;
  const stand = await page.evaluate(() => {
    const text = (/** @type {Element|null} */ el) => (el ? (el.textContent || "").replace(/\s+/g, " ").trim() : null);
    const s = /** @type {any} */ (window).__bitZeigen.bim.kosten3d();
    const b = document.querySelector('[data-testid="bauzustand-3d"]');
    return {
      bauzustand: b ? { sichtbar: b.getAttribute("data-sichtbar"), gesamt: b.getAttribute("data-gesamt") } : null,
      szene: { an: s.an, netze: s.elemente.filter((/** @type {any} */ e) => e.art).map((/** @type {any} */ e) => ({ art: e.art, schluessel: e.schluessel, betrag: e.betrag, sichtbar: e.sichtbar, muster: e.muster })) },
      legende: [...document.querySelectorAll('[data-testid="kosten-zeile"]')].map(text),
      ausgeblendet: text(document.querySelector('[data-testid="kosten-nicht-gezeichnet"]')),
      summe: text(document.querySelector('[data-testid="kosten-summe"]')),
    };
  });
  fs.writeFileSync(path.join(BILD_ORDNER, `${name}.json`), JSON.stringify(stand, null, 2));
  await page.screenshot({ path: path.join(BILD_ORDNER, `${name}.png`) });
}

/** One command through the register's JSON line; returns the parsed answer {id, ok, result|error}. */
const befehl = (page, id, params = {}) => page.evaluate(
  ([i, p]) => JSON.parse(/** @type {any} */ (window).__bitBefehle.zeileBearbeiten(JSON.stringify({ id: i, method: "ausfuehren", params: { befehl: i, params: p } }))),
  [id, params]);

/** The lens as the scene applied it (test hook of the studio). */
const szene = (page) => page.evaluate(() => /** @type {any} */ (window).__bitZeigen.bim.kosten3d());

/**
 * Opens the navigator ("Mappe") of the studio: it is closed after every page load, and the saved views with their name field only
 * exist while it is open (same step as bauteilkern-107-12.spec.js).
 */
async function mappeOeffnen(page) {
  const knopf = page.getByRole("button", { name: "Mappe ein-/ausblenden" });
  if ((await knopf.getAttribute("aria-pressed")) !== "true") await knopf.click();
  await expect(page.getByTestId("ausschnitt-name")).toBeVisible({ timeout: 20000 }); // lazy block of the navigator
}

/** How far the 3D canvas sticks out of its container, px ("0/0" = it fits in width and height), and the container's size. */
const flaeche = (page) => page.evaluate(() => {
  const c = document.querySelector("canvas[data-engine]"), e = c?.parentElement;
  if (!c || !e) return null;
  const a = c.getBoundingClientRect(), b = e.getBoundingClientRect();
  return { ueber: `${Math.round(a.width - b.width)}/${Math.round(a.height - b.height)}`, breite: Math.round(b.width), hoehe: Math.round(b.height) };
});
/** The canvas has the size of its container (polled: the size follows a frame after the layout). */
const passt = (page, wozu) => expect.poll(async () => (await flaeche(page))?.ueber ?? null, { timeout: 10000, message: wozu }).toBe("0/0");

/**
 * What THIS run created, per project: [entity, id] of every record, in the order of creation. The cleanup deletes these ids and
 * nothing else.
 * @type {Map<string, Array<[string, string]>>}
 */
const erzeugt = new Map();

/** Creates a record in a project of this run and remembers its id for the cleanup. @returns {Promise<any>} the stored record */
async function anlegen(request, art, data) {
  const liste = erzeugt.get(String(data.project_id));
  expect(liste, `${art}: das Projekt ${data.project_id} hat dieser Lauf angelegt`).toBeTruthy();
  const r = await request.post(`/api/entities/${art}`, { data });
  expect(r.ok(), `${art} anlegen`).toBeTruthy();
  const d = await r.json();
  liste.push([art, String(d.id)]);
  return d;
}

/**
 * Project-bound record kinds of the app: every `entities.<Kind>.filter({ project_id })` in the sources on 23.12.2026. Before a
 * project is deleted the cleanup looks into each of them. A kind that is not in this list cannot be seen — the list is an extra
 * check inside a throwaway data set, never the reason to delete a project in any other.
 */
const PROJEKT_ARTEN = ["LVPosition", "BimSnapshot", "BimModel", "SpaceProgram", "Tender", "ScheduleTask", "Issue", "BuildingComplex", "Building", "IfcAenderung",
  "Bid", "Document", "Plan", "Measurement", "EnergyScenario", "Durchbruch", "Comment", "BauteilMeldung", "BautagebuchEintrag", "AsrRaum", "SiteUnit", "SiGe", "RegelLauf",
  "PruefLauf", "ProjectFolder", "ProjectContract", "PreisSchicht", "ModelVersion", "MengenRegel", "Machbarkeit", "KostenStand", "HoaiPlan", "Genehmigung", "FoerderAntrag",
  "Deckung", "Bemusterung", "BauherrModell", "AvaFilter", "Auflage", "AuditLog", "Abnahme"];

/**
 * The folder named by BIT_DATA_DIR if it carries the mark of scripts/e2e-testdaten-reset.mjs (a real file ".bit-testdaten" whose
 * content is the folder's real path) and CI is set — Playwright then starts its own server with this environment instead of
 * reusing one that runs on other data (playwright.config.js). Else null.
 * @returns {string|null} real path of the marked folder
 */
function markierterOrdner() {
  try {
    if (!process.env.CI || !process.env.BIT_DATA_DIR) return null;
    const echt = fs.realpathSync(process.env.BIT_DATA_DIR);
    const marke = path.join(echt, ".bit-testdaten");
    return !fs.lstatSync(marke).isSymbolicLink() && fs.readFileSync(marke, "utf-8").trim() === echt ? echt : null;
  } catch { return null; }
}

/** @type {boolean|null} null = not checked yet */
let isoliertBelegt = null;
/**
 * Is the data set this run works on PROVABLY a throwaway test folder? The folder is marked (markierterOrdner) AND the server this
 * run talks to really writes into it: a project this run created through that server — with the id the server answered and the
 * run id in its name — stands in that folder's db.json. So the proof is about the server actually addressed, not about an
 * environment variable alone. Call it after the first project exists. Anything missing or unreadable: not isolated (fail-closed).
 * @returns {Promise<boolean>}
 */
async function isoliert() {
  if (isoliertBelegt !== null) return isoliertBelegt;
  const ordner = markierterOrdner();
  if (!ordner || !erzeugt.size) return false; // without a project of this run there is nothing to recognise in the file yet
  for (let v = 0; v < 60; v += 1) { // the server writes its file shortly after a change
    try {
      const projekte = JSON.parse(fs.readFileSync(path.join(ordner, "db.json"), "utf-8"))?.Project;
      if (Array.isArray(projekte) && projekte.some((p) => erzeugt.has(String(p?.id)) && String(p?.name || "").endsWith(LAUF))) { isoliertBelegt = true; return true; }
    } catch { /* not written yet, or half written */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  isoliertBelegt = false;
  return false;
}

/**
 * Deletes ONE record by its id and checks the answer: deleted (200) or already gone (404), and afterwards not readable any more.
 * Soft checks: a cleanup in a finally must not hide the error of the test itself.
 */
async function loeschen(request, art, id) {
  const r = await request.delete(`/api/entities/${art}/${id}`);
  expect.soft([200, 404], `Löschen von ${art} ${id}: Antwort ${r.status()}`).toContain(r.status());
  expect.soft((await request.get(`/api/entities/${art}/${id}`)).status(), `${art} ${id} ist nach dem Löschen nicht mehr lesbar`).toBe(404);
}

/**
 * Cleans up a project THIS run created. Always: deletes the records this run created in it, by their remembered ids. The project
 * record itself goes only if the data set is provably a throwaway test folder (isoliert()) AND nothing else hangs on the project
 * (PROJEKT_ARTEN) — else it stays as it is. An id this run did not create (unknown, foreign, of an earlier run): nothing happens.
 * @param {string|null|undefined} id project id as returned by projektAnlegen()
 * @param {{projektBehalten?: boolean}} [opt] projektBehalten: keep the project record whatever the proof says — the option can only
 *   tighten the rule (the last test uses it to show the branch of a data set that is not provably isolated); nothing can
 *   replace the proof of isolation
 * @returns {Promise<{geloescht: boolean, grund: null|"nicht-von-diesem-lauf"|"nicht-isoliert"|"fremder-inhalt", fremd: Array<[string, string]>}>}
 *   geloescht: the project record is gone; fremd: [kind, id] of what still hangs on the project ("nicht prüfbar" as id when a kind
 *   could not be read)
 */
async function projektLoeschen(request, id, opt = {}) {
  const liste = id ? erzeugt.get(String(id)) : null;
  if (!liste) return { geloescht: false, grund: "nicht-von-diesem-lauf", fremd: [] };
  // before the own records go: the proof reads this run's project in the server's data file
  const wegwerf = opt.projektBehalten === true ? false : await isoliert();
  for (const [art, did] of [...liste].reverse()) await loeschen(request, art, did);
  liste.length = 0;
  if (!wegwerf) return { geloescht: false, grund: "nicht-isoliert", fremd: [] };
  /** @type {Array<[string, string]>} */
  const fremd = [];
  for (const art of PROJEKT_ARTEN) {
    const r = await request.get(`/api/entities/${art}?project_id=${encodeURIComponent(id)}`);
    if (!r.ok()) { fremd.push([art, "nicht prüfbar"]); continue; }
    for (const d of await r.json()) if (String(d?.project_id) === String(id)) fremd.push([art, String(d.id)]);
  }
  if (fremd.length) return { geloescht: false, grund: "fremder-inhalt", fremd };
  await loeschen(request, "Project", id);
  erzeugt.delete(String(id));
  return { geloescht: true, grund: null, fremd: [] };
}

/**
 * A 10 × 8 m house with two storeys of 3 m and one drawn inner wall, in a new project. Refuses to run beside any project of the
 * same name (the page opens a project by its name); nothing is ever deleted to make room.
 * @returns {Promise<string>} project id
 */
async function projektAnlegen(request, name) {
  const da = (await (await request.get(`/api/entities/Project?name=${encodeURIComponent(name)}`)).json()).filter((p) => p.name === name);
  if (da.length) throw new Error(`Ein Projekt heißt schon „${name}“: Der Test legt nichts an und löscht nichts.`);
  const r = await request.post("/api/entities/Project", { data: {
    name, build_kind: "neubau", status: "concept", e2e_marke: PROJEKT_MARKE,
    kosten_zuschlaege: { reserve_satz: 0.1, reserve_ohne_kg: ["442"], gu_satz: 0.12, ust_satz: 0.19 },
    preissteigerung: { aktiv: false },
  } });
  expect(r.ok(), "Projekt anlegen").toBeTruthy();
  const id = String((await r.json()).id);
  erzeugt.set(id, []);
  await anlegen(request, "BimModel", {
    project_id: id, unit: "m", storeys: 2, storeyHeight: 3,
    footprintM: [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }],
    customWalls: [{ a: { x: -2, z: 0 }, b: { x: 2, z: 0 }, level: 0, height: 3, composite: "cavity", _idx: 1, guid: WAND_GUID, status: "neubau", kg: "341" }],
  });
  return id;
}

/** The three positions of the hand calculation in the file header. */
async function lvAnlegen(request, id) {
  const position = (oz, titel, din276, unit, quantity, unit_price) => ({
    project_id: id, oz, trade: "Rohbau", title: titel, short_text: titel, unit, quantity, unit_price, din276, din276_fassung: "2018", ust_satz: 0.19 });
  for (const p of [
    position("01.01", "Außenwand Mauerwerk", "331", "m²", 216, 100),
    position("02.01", "Innenwand Mauerwerk", "341", "m²", 10, 100),
    position("00.01", "Baustelleneinrichtung", "391", "psch", 1, 2000),
  ]) await anlegen(request, "LVPosition", p);
}

/** Text of a legend field as shown, e.g. "1.190 €" (the space is a no-break space on the page). */
const feld = async (page, testid) => ((await page.getByTestId(testid).textContent()) || "").replace(/\s/g, " ");

test.describe("Kosten-Brille der 3D-Ansicht", () => {
  test("Brille einschalten: Legende und Summen wie die Kostenschätzung, Betrag auf dem Bauteil, Ausschnitt, gewähltes Bauteil", async ({ page, request }) => {
    test.setTimeout(120000); // one page load, one reload, and the waits for the stored view
    page.setDefaultTimeout(30000); // an action that cannot be done names itself (the default waits until the test's own timeout)
    let id = null;
    await page.setViewportSize({ width: 1400, height: 1000 });
    try {
      await nurLocalhost(page);
      const warnungen = wache(page);
      const alles = [];
      page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") alles.push(`${m.type()}: ${m.text()}`); });
      id = await projektAnlegen(request, NAME);
      await lvAnlegen(request, id);

      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle) && !!(/** @type {any} */ (window).__bitZeigen?.bim), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("kosten-legende")).toHaveCount(0);
      expect((await szene(page)).an, "ohne die Brille liegt nichts auf den Netzen").toBe(false);

      // --- lens on: legend, and the sums of the estimate ---
      await page.getByTestId("brille-3d").selectOption("kosten");
      await expect(page.getByTestId("kosten-legende")).toBeVisible();
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/, { timeout: 30000 });
      await expect(page.getByTestId("kosten-nicht-zuordenbar")).toHaveText(/^8\.820\s€$/);
      await expect(page.getByTestId("kosten-hinweis")).toHaveCount(0);
      // BoQ and model were never compared in this project: the legend does not warn without a state to compare with
      await expect(page.getByTestId("kosten-modell-neuer")).toHaveCount(0);
      expect(await page.getByTestId("kosten-zeile").count(), "Legende hat Klassen mit Farbe").toBeGreaterThan(0);
      // site setup (KG 391) is spread over no element: it is a row of its own, like reserve and surcharge
      await expect(page.getByTestId("kosten-legende")).toContainText("KG 300");
      await expect(page.getByTestId("kosten-legende")).toContainText("Reserve");
      await expect(page.getByTestId("kosten-legende")).toContainText("GU-Zuschlag");

      // --- the scene: the drawn wall carries 1.190 € as a pattern, the hull walls together 25.704 € ---
      await expect.poll(async () => (await szene(page)).an, { timeout: 30000 }).toBe(true);
      await expect.poll(async () => (await szene(page)).elemente.find((e) => e.schluessel === "wall|1")?.betrag ?? null, { timeout: 30000 }).toBe(1190);
      const s = await szene(page);
      const wand = s.elemente.find((e) => e.schluessel === "wall|1");
      expect(wand.muster, "der Betrag liegt als Muster auf der Wand").toBe(true);
      const huelle = new Map(s.elemente.filter((e) => String(e.schluessel).startsWith("wallShell|")).map((e) => [e.schluessel, e.betrag]));
      expect(huelle.size, "zwei Geschosse × vier Hüllwände").toBe(8);
      expect(Math.round([...huelle.values()].reduce((a, b) => a + b, 0) * 100) / 100).toBe(25704);
      // 10 m edge of a storey: 30 of 216 m² → 3.570 €
      expect(Math.max(...huelle.values())).toBe(3570);

      await bild(page, "1-ampel-leuchtend");

      // --- numbers off: colour only; on again ---
      await page.getByTestId("kosten-zahlen").uncheck();
      await expect.poll(async () => (await szene(page)).elemente.find((e) => e.schluessel === "wall|1")?.muster).toBe(false);
      await page.getByTestId("kosten-zahlen").check();
      await expect.poll(async () => (await szene(page)).elemente.find((e) => e.schluessel === "wall|1")?.muster).toBe(true);

      if (BILD_ORDNER) {
        await bild(page, "2-ohne-zahlen-wieder-an");
        await page.getByTestId("kosten-stil").selectOption("flaeche"); await bild(page, "3-ampel-flaeche");
        await page.getByTestId("kosten-skala").selectOption("gruen"); await page.getByTestId("kosten-stil").selectOption("leuchtend"); await bild(page, "4-gruen-leuchtend");
        await page.getByTestId("kosten-skala").selectOption("kostengruppe"); await bild(page, "5-kostengruppe");
        await page.getByTestId("kosten-skala").selectOption("ampel"); await page.getByTestId("kosten-modus").selectOption("je_m2"); await bild(page, "6-je-m2");
        await page.getByTestId("kosten-modus").selectOption("betrag");
      }

      // --- net: the same split without VAT ---
      await page.getByTestId("kosten-brutto").uncheck();
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^30\.012\s€$/);
      await page.getByTestId("kosten-brutto").check();
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/);

      // --- a saved 3D view keeps the lens (regression 23.12.2026: it was dropped on saving): store, lens off, apply ---
      await mappeOeffnen(page);
      // regression 23.12.2026: with the Mappe open the 3D canvas kept its old width and lay over the Mappe — its controls could not
      // be clicked. The canvas must fit its container, and the button must be the topmost element at its own place.
      await expect.poll(() => page.evaluate(() => {
        const c = document.querySelector("canvas[data-engine]");
        return c && c.parentElement ? Math.round(c.getBoundingClientRect().width - c.parentElement.getBoundingClientRect().width) : null;
      }), { timeout: 10000 }).toBeLessThanOrEqual(0);
      expect(await page.evaluate(() => {
        const k = document.querySelector('[data-testid="ausschnitt-speichern"]');
        if (!k) return "kein Knopf";
        k.scrollIntoView({ block: "center" });
        const b = k.getBoundingClientRect();
        const oben = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
        return oben === k || k.contains(oben) ? "frei" : `verdeckt von ${oben?.tagName}`;
      }), "der Knopf „+ speichern“ ist in der 3D-Ansicht nicht verdeckt").toBe("frei");
      await page.getByTestId("ausschnitt-name").fill("Kosten 3D");
      await page.getByTestId("ausschnitt-speichern").click();
      const gespeichert = async () => ((await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json())[0]?.ansicht_layer?.ausschnitte || []).find((a) => a.name === "Kosten 3D") ?? null;
      await expect.poll(async () => (await gespeichert())?.brille ?? null, { timeout: 20000 }).toBe("kosten");
      expect((await gespeichert()).type).toBe("3d");
      await page.getByTestId("brille-3d").selectOption("eingabe");
      await expect(page.getByTestId("kosten-legende")).toHaveCount(0);
      await page.getByTestId("ausschnitt").filter({ hasText: "Kosten 3D" }).getByTestId("ausschnitt-anwenden").click();
      await expect(page.getByTestId("brille-3d")).toHaveValue("kosten");
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/, { timeout: 30000 });

      // --- and after a reload, with the browser's own lens choice removed: only the stored view can bring the lens back ---
      await page.evaluate(() => window.localStorage.removeItem("bit.brillen"));
      await page.reload();
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitBefehle) && !!(/** @type {any} */ (window).__bitZeigen?.bim), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });
      await expect(page.getByTestId("brille-3d")).toHaveValue("eingabe");
      await mappeOeffnen(page);
      await expect(page.getByTestId("ausschnitt").filter({ hasText: "Kosten 3D" })).toBeVisible({ timeout: 20000 });
      await page.getByTestId("ausschnitt").filter({ hasText: "Kosten 3D" }).getByTestId("ausschnitt-anwenden").click();
      await expect(page.getByTestId("brille-3d")).toHaveValue("kosten");
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/, { timeout: 30000 });
      await expect.poll(async () => (await szene(page)).an, { timeout: 30000 }).toBe(true);

      // --- the selected element: amount, cost group, BoQ position ---
      const gewaehlt = await befehl(page, "auswahl-guid", { guid: WAND_GUID });
      expect(gewaehlt.ok, JSON.stringify(gewaehlt)).toBe(true);
      const auswahl = page.getByTestId("kosten-auswahl");
      await expect(auswahl).toContainText(/1\.190\s€/, { timeout: 15000 });
      await expect(auswahl).toContainText("Kostengruppe 341");
      await expect(auswahl).toContainText("02.01 Innenwand Mauerwerk");
      await bild(page, "7-auswahl");

      // --- lens off: the materials from before are back ---
      await page.getByTestId("brille-3d").selectOption("eingabe");
      await expect(page.getByTestId("kosten-legende")).toHaveCount(0);
      await expect.poll(async () => (await szene(page)).an).toBe(false);
      await bild(page, "8-brille-aus");
      if (BILD_ORDNER) fs.writeFileSync(path.join(BILD_ORDNER, "konsole.json"), JSON.stringify(alles, null, 2));

      expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
    } finally {
      await projektLoeschen(request, id);
    }
  });

  test("Projekt ohne LV: klarer Hinweis statt leerer Farben", async ({ page, request }) => {
    await page.setViewportSize({ width: 1400, height: 1000 });
    let id = null;
    try {
      await nurLocalhost(page);
      const warnungen = wache(page);
      id = await projektAnlegen(request, NAME_LEER);
      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME_LEER)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitZeigen?.bim), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });
      await page.getByTestId("brille-3d").selectOption("kosten");
      await expect(page.getByTestId("kosten-hinweis")).toContainText("noch kein LV mit Preisen", { timeout: 30000 });
      await expect(page.getByTestId("kosten-summe")).toHaveCount(0);
      expect((await szene(page)).an, "ohne Beträge bleibt das Modell, wie es ist").toBe(false);
      expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
    } finally {
      await projektLoeschen(request, id);
    }
  });

  test("3D-Fläche folgt ihrem Behälter: Mappe auf und zu, Fenstergröße, Ansichtswechsel, Reiterwechsel", async ({ page, request }) => {
    test.setTimeout(120000);
    page.setDefaultTimeout(30000);
    await page.setViewportSize({ width: 1400, height: 1000 });
    const mappe = page.getByRole("button", { name: "Mappe ein-/ausblenden" });
    let id = null;
    try {
      await nurLocalhost(page);
      const warnungen = wache(page);
      id = await projektAnlegen(request, NAME_FLAECHE);
      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME_FLAECHE)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitZeigen?.bim), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });
      await passt(page, "nach dem Laden");
      const anfang = await flaeche(page);

      // --- Mappe open: the drawing area gets narrower, the canvas follows; a real click reaches the Mappe ---
      await mappeOeffnen(page);
      await expect.poll(async () => (await flaeche(page)).breite, { message: "die Mappe nimmt der Zeichenfläche Breite" }).toBeLessThan(anfang.breite);
      await passt(page, "Mappe offen");
      await page.getByTestId("ausschnitt-name").fill("Nur 3D");
      await page.getByTestId("ausschnitt-speichern").click();
      await expect(page.getByTestId("ausschnitt").filter({ hasText: "Nur 3D" })).toBeVisible();

      // --- Mappe closed: back to the full width ---
      await mappe.click();
      await expect(mappe).toHaveAttribute("aria-pressed", "false");
      await expect.poll(async () => (await flaeche(page)).breite).toBe(anfang.breite);
      await passt(page, "Mappe wieder zu");

      // --- window smaller, taller (the panel height follows the window), and back ---
      await page.setViewportSize({ width: 1150, height: 900 });
      await expect.poll(async () => (await flaeche(page)).breite).toBeLessThan(anfang.breite);
      await passt(page, "Fenster kleiner");
      await page.setViewportSize({ width: 1400, height: 1300 });
      await passt(page, "Fenster höher");
      const hoch = await flaeche(page);
      expect(hoch.hoehe, "die Planhöhe folgt der Fensterhöhe").toBeGreaterThan(anfang.hoehe);
      await page.setViewportSize({ width: 1400, height: 1000 });
      await expect.poll(async () => (await flaeche(page)).hoehe).toBe(anfang.hoehe);
      await passt(page, "Fenster wie am Anfang");

      // --- another view and back, with the Mappe opened meanwhile: the hidden 3D area takes no size, back in 3D it fits ---
      await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
      await mappeOeffnen(page);
      await page.getByRole("button", { name: "Ansicht 3D" }).click();
      await expect(page.locator("canvas[data-engine]")).toBeVisible();
      await expect.poll(async () => (await flaeche(page)).breite).toBeLessThan(anfang.breite);
      await passt(page, "zurück in 3D, Mappe offen");

      // --- leave the studio (another tab of the designer) and come back: the observer goes with the scene, a new one comes ---
      await page.getByRole("tab", { name: "Raumprogramm" }).click();
      await expect(page.locator("canvas[data-engine]")).toHaveCount(0);
      await page.getByRole("tab", { name: "Gebäudemodell" }).click();
      await expect(page.locator("canvas[data-engine]")).toBeVisible({ timeout: 60000 });
      await passt(page, "nach dem Reiterwechsel");
      await mappeOeffnen(page);
      await passt(page, "nach dem Reiterwechsel, Mappe offen");

      expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
    } finally {
      await projektLoeschen(request, id);
    }
  });

  test("Zusammenspiel: Ebenen-Kombination, grafische Regel, Rückkehr aus dem Grundriss, Bauzustand nach Datum", async ({ page, request }) => {
    test.setTimeout(180000);
    page.setDefaultTimeout(30000);
    await page.setViewportSize({ width: 1400, height: 1000 });
    const NAME_Z = `E2E Kosten-Brille Zusammenspiel ${LAUF}`;
    let id = null;
    // a graphic rule on the drawn wall (status "neubau"); the generated hull has no status and stays without a rule
    const REGEL = { wenn: { feld: "status", operator: "=", wert: "neubau" }, dann: { fuellung: "warnung" } };
    try {
      await nurLocalhost(page);
      const warnungen = wache(page);
      id = await projektAnlegen(request, NAME_Z);
      await lvAnlegen(request, id);
      const modell = (await (await request.get(`/api/entities/BimModel?project_id=${id}`)).json())[0];
      // two stored 3D views: a named layer combination with the lens, and an own combination without the wall layer plus the rule
      expect((await request.put(`/api/entities/BimModel/${modell.id}`, { data: { ansicht_layer: { ausschnitte: [
        { id: "a1", name: "Rohbau mit Kosten", type: "3d", level: 0, scale: 100, combo: "Rohbau", brille: "kosten" },
        { id: "a2", name: "Ohne Wände mit Regel", type: "3d", level: 0, scale: 100, combo: "Eigene",
          ebenen_sichtbar: ["terrain", "terrainNeu", "context", "shell", "attika", "columns", "zones", "openings"], brille: "kosten", regeln: [REGEL] },
      ] } } })).ok(), "ansicht_layer schreiben").toBeTruthy();
      // the BoQ of this project was "checked" against another state of the model: a stamp whose window group has another fingerprint
      // (version "modell1" = ABGLEICH_VERSION of @core/lib/modellAbgleich.js; another version would count as "never compared")
      expect((await request.put(`/api/entities/Project/${id}`, { data: { modellabgleich: { projekt_id: id, version: "modell1", geprueft_am: "2026-12-01T12:00:00.000Z", weg: "app",
        gruppen: { fenster: { hash: "anderer-stand", kennzahl: "4 × Dreiflügelig 2,70 × 1,40 m" } } } } })).ok(), "modellabgleich schreiben").toBeTruthy();
      // schedule: only the drawn wall is linked (by its GUID); everything else has no task and is hidden by the date filter.
      // The names carry no word for an element kind: a task without listed GUIDs is linked by the words of its name ("Innenwand"
      // would also take the hull walls — bauteil4d.js; that rule has its own tests in tests/unit/bauteil4d.test.js).
      for (const v of [
        { name: "Abschnitt 1 (E2E Kosten-Brille)", trade: "Sonstiges", start_date: "2027-01-04", end_date: "2027-01-29" },
        { name: "Abschnitt 2 (E2E Kosten-Brille)", trade: "Sonstiges", start_date: "2027-03-01", end_date: "2027-03-26", bauteil_guids: [WAND_GUID] },
      ]) await anlegen(request, "ScheduleTask", { project_id: id, progress: 0, ...v });

      await page.goto(`/ComplexDesigner?projekt=${encodeURIComponent(NAME_Z)}&tab=bim`);
      await page.waitForFunction(() => !!(/** @type {any} */ (window).__bitZeigen?.bim), null, { timeout: 60000 });
      await expect(page.locator("canvas:visible").first()).toBeVisible({ timeout: 60000 });
      await mappeOeffnen(page);
      const ausschnitt = (name) => page.getByTestId("ausschnitt").filter({ hasText: name }).getByTestId("ausschnitt-anwenden");
      const wand = async () => (await szene(page)).elemente.find((e) => e.schluessel === "wall|1") ?? null;
      const huelleSumme = async () => {
        const m = new Map((await szene(page)).elemente.filter((e) => e.sichtbar && String(e.schluessel).startsWith("wallShell|")).map((e) => [e.schluessel, e.betrag]));
        return Math.round([...m.values()].reduce((a, b) => a + b, 0) * 100) / 100;
      };

      // --- (1) stored view with the layer combination "Rohbau": the lens comes with it, everything priced is shown ---
      await ausschnitt("Rohbau mit Kosten").click();
      await expect(page.getByTestId("brille-3d")).toHaveValue("kosten");
      await expect(page.getByRole("combobox", { name: "Layer-Kombination" })).toHaveValue("Rohbau");
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/, { timeout: 30000 });
      // the model differs from the state the BoQ was checked against (stamp above): the legend says whose state the amounts are
      await expect(page.getByTestId("kosten-modell-neuer")).toContainText("Modell geändert, LV prüfen");
      await expect(page.getByTestId("kosten-nicht-zuordenbar")).toHaveText(/^8\.820\s€$/);
      await expect.poll(async () => (await wand())?.muster ?? null, { timeout: 30000 }).toBe(true);
      await expect(page.getByTestId("kosten-nicht-gezeichnet")).toHaveCount(0);
      expect(await huelleSumme()).toBe(25704);

      // --- (2) own combination without the wall layer: the wall's amount moves to "hidden", the total stays ---
      await ausschnitt("Ohne Wände mit Regel").click();
      await expect(page.getByTestId("kosten-nicht-gezeichnet")).toContainText(/1\.190\s€/, { timeout: 30000 });
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/);
      await expect(page.getByTestId("kosten-nicht-zuordenbar")).toHaveText(/^8\.820\s€$/);
      expect(await wand(), "die ausgeblendete Wand trägt in der Szene keinen Betrag").toBeNull();
      expect(await huelleSumme()).toBe(25704);

      // --- (3) wall layer on again by a real click: the graphic rule of the view paints the wall and wins over the lens ---
      await page.getByRole("button", { name: "Ebenen-Panel ein-/ausblenden" }).getAttribute("aria-pressed").then(async (an) => { if (an !== "true") await page.getByRole("button", { name: "Ebenen-Panel ein-/ausblenden" }).click(); });
      await page.getByRole("button", { name: "Sichtbarkeit Wände" }).click();
      await expect(page.getByTestId("kosten-nicht-gezeichnet")).toHaveCount(0);
      await expect.poll(async () => (await wand())?.betrag ?? null).toBe(1190);
      const w = await wand();
      expect(w.muster, "auf der von der Regel gefärbten Wand liegt kein Kostenmuster").toBe(false);
      expect(w.farbe, "die Brille hat das Material der Regel-Wand nicht ersetzt").toBeNull();
      const regelWand = (await page.evaluate(() => /** @type {any} */ (window).__bitZeigen.bim.brille3d())).elemente.find((e) => e.art === "wall");
      expect(regelWand.regel, "die grafische Regel greift auf der Wand").toBe(0);
      // the amount of the rule-painted wall still counts as shown: 1.190 € in the lowest class, the total unchanged
      await expect(page.getByTestId("kosten-zeile").first()).toContainText("(1)");
      await expect(page.getByTestId("kosten-zeile").first()).toContainText(/1\.190\s€/);
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/);

      // --- (4) to the floor plan and back: the lens of the 3D view is still on, with the same sums ---
      await page.getByRole("button", { name: "Ansicht Grundriss" }).click();
      await expect(page.getByTestId("kosten-legende")).toHaveCount(0);
      await page.getByRole("button", { name: "Ansicht 3D" }).click();
      await expect(page.getByTestId("brille-3d")).toHaveValue("kosten");
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/, { timeout: 30000 });
      await expect.poll(async () => (await szene(page)).an, { timeout: 30000 }).toBe(true);
      expect(await huelleSumme()).toBe(25704);

      // --- (5) construction state at a date: what is not built yet is hidden and counts as hidden; the classes sum what stands ---
      await page.getByTestId("leiste-bauzustand").click();
      const regler = page.getByTestId("bauzustand-regler");
      await expect(regler).toBeVisible();
      const von = Number(await regler.getAttribute("min")), bis = Number(await regler.getAttribute("max"));
      await regler.fill(String(von + 37 * 86400000)); // 10.02.2027: between the two tasks, nothing stands
      await expect(page.getByTestId("bauzustand-3d")).toHaveAttribute("data-sichtbar", "0");
      await page.waitForTimeout(BILD_ORDNER ? 800 : 0);
      await beleg(page, "bauzustand-nichts-steht");
      await expect(page.getByTestId("kosten-nicht-gezeichnet")).toContainText(/26\.894\s€/);
      await expect(page.getByTestId("kosten-summe")).toHaveText(/^35\.714\s€$/);
      // the last day on the slider's grid (a range input refuses a value off its steps; its max is the end of that day)
      await regler.fill(String(von + Math.floor((bis - von) / 86400000) * 86400000)); // 26.03.2027: the inner wall stands, the hull has no task
      await expect(page.getByTestId("bauzustand-3d")).toHaveAttribute("data-sichtbar", "1");
      await page.waitForTimeout(BILD_ORDNER ? 800 : 0);
      await beleg(page, "bauzustand-wand-steht");
      await expect(page.getByTestId("kosten-nicht-gezeichnet")).toContainText(/25\.704\s€/);
      await expect(page.getByTestId("kosten-zeile").first()).toContainText(/1\.190\s€/);
      expect(await feld(page, "kosten-summe")).toBe("35.714 €");
      await page.getByTestId("leiste-bauzustand").click(); // filter off: everything is shown again
      await expect(page.getByTestId("kosten-nicht-gezeichnet")).toHaveCount(0);

      expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
    } finally {
      await projektLoeschen(request, id); // with the schedule tasks this run created in it
    }
  });

  test("Bereinigung: löscht nur, was dieser Lauf selbst angelegt hat; fremde, gleichnamige, gleich markierte Datensätze und unbekannter Projektinhalt bleiben unverändert", async ({ request }) => {
    // Same-named foreign projects and deletions of sentinels: only in a data set that is provably a throwaway test folder.
    test.skip(!markierterOrdner(), "nur im nachweislich isolierten Wegwerf-Datenbestand (BIT_DATA_DIR mit Markierung, CI gesetzt)");
    const NAME_EIGEN = `E2E Kosten-Brille Bereinigung ${LAUF}`;
    const NAME_ZWEI = `E2E Kosten-Brille Bereinigung zwei ${LAUF}`;
    let id2 = null;
    const SENTINEL = `Sentinel der Kosten-Brille-Bereinigung ${LAUF}`;
    // Sentinels: created by this test with plain requests, NOT through anlegen() — for the cleanup they are foreign records.
    /** @type {Array<[string, string]>} */
    const sentinels = [];
    const fremdAnlegen = async (art, data) => {
      const r = await request.post(`/api/entities/${art}`, { data });
      expect(r.ok(), `Sentinel ${art} anlegen`).toBeTruthy();
      const d = await r.json();
      sentinels.push([art, String(d.id)]);
      return d;
    };
    const lesen = async (art, sid) => { const r = await request.get(`/api/entities/${art}/${sid}`); return r.ok() ? r.json() : null; };
    const alleSentinels = async () => Promise.all(sentinels.map(([art, sid]) => lesen(art, sid)));
    const vorgang = (project_id, name) => ({ project_id, name, trade: "Sonstiges", start_date: "2027-01-04", end_date: "2027-01-29", progress: 0 });
    let id = null;
    try {
      // the test project of this run, with BoQ and a task, all remembered by id
      id = await projektAnlegen(request, NAME_EIGEN);
      expect(await isoliert(), "der Server dieses Laufs schreibt in den markierten Wegwerf-Ordner (Laufkennung in dessen db.json)").toBe(true);
      await lvAnlegen(request, id);
      await anlegen(request, "ScheduleTask", vorgang(id, "Abschnitt 1 (E2E Kosten-Brille)"));
      const eigene = [...erzeugt.get(id)];
      expect(eigene.map(([art]) => art).sort()).toEqual(["BimModel", "LVPosition", "LVPosition", "LVPosition", "ScheduleTask"]);

      // (a) a foreign project with records of its own
      const fremd = await fremdAnlegen("Project", { name: `E2E Kosten-Brille Sentinel fremd ${LAUF}`, build_kind: "neubau", status: "concept" });
      await fremdAnlegen("ScheduleTask", vorgang(fremd.id, SENTINEL));
      await fremdAnlegen("LVPosition", { project_id: fremd.id, oz: "99.01", trade: "Rohbau", title: SENTINEL, short_text: SENTINEL, unit: "psch", quantity: 1, unit_price: 123, din276: "391" });
      // (b) a foreign project with the SAME name and the SAME mark as the test project, and records that look like the test's own
      const gleich = await fremdAnlegen("Project", { name: NAME_EIGEN, build_kind: "neubau", status: "concept", e2e_marke: PROJEKT_MARKE });
      await fremdAnlegen("ScheduleTask", vorgang(gleich.id, "Abschnitt 1 (E2E Kosten-Brille)"));
      await fremdAnlegen("LVPosition", { project_id: gleich.id, oz: "01.01", trade: "Rohbau", title: "Außenwand Mauerwerk", short_text: "Außenwand Mauerwerk", unit: "m²", quantity: 216, unit_price: 100, din276: "331", ust_satz: 0.19 });
      // (c) foreign records inside the test project itself: one of a kind the run also creates, one of a kind it never creates
      const imEigenenVorgang = await fremdAnlegen("ScheduleTask", vorgang(id, SENTINEL));
      const imEigenenFilter = await fremdAnlegen("AvaFilter", { project_id: id, name: SENTINEL });

      const vorher = await alleSentinels();
      expect(vorher.every(Boolean), "alle Sentinels sind vor der Bereinigung lesbar").toBe(true);
      expect(vorher).toHaveLength(8);
      const projektVorher = await lesen("Project", id);

      // an id this run did not create — even of a project with the same name and mark: nothing happens
      expect(await projektLoeschen(request, gleich.id)).toEqual({ geloescht: false, grund: "nicht-von-diesem-lauf", fremd: [] });
      expect(await alleSentinels()).toEqual(vorher);
      expect(await lesen("Project", id), "das eigene Projekt steht noch").toEqual(projektVorher);

      // the cleanup of the test project: its own records are gone, by id — and because unknown content hangs on the project,
      // the project itself STAYS, unchanged (the server would not cascade; deleting it would orphan the two foreign records)
      const erste = await projektLoeschen(request, id);
      expect(erste.geloescht, "mit fremdem Inhalt bleibt das Projekt stehen").toBe(false);
      expect(erste.grund).toBe("fremder-inhalt");
      expect(erste.fremd.map(([art, fid]) => `${art}/${fid}`).sort()).toEqual([`AvaFilter/${imEigenenFilter.id}`, `ScheduleTask/${imEigenenVorgang.id}`]);
      for (const [art, did] of eigene) expect(await lesen(art, did), `${art} ${did} des Laufs ist gelöscht`).toBeNull();
      expect(await lesen("Project", id), "das Projekt mit fremdem Inhalt ist unverändert").toEqual(projektVorher);
      // every sentinel is exactly as before: the foreign project, the same-named and same-marked one, the foreign records in the test project
      expect(await alleSentinels()).toEqual(vorher);

      // projects of that name exist: the spec creates nothing and deletes nothing
      await expect(projektAnlegen(request, NAME_EIGEN)).rejects.toThrow(/heißt schon/);
      expect((await (await request.get(`/api/entities/Project?name=${encodeURIComponent(NAME_EIGEN)}`)).json()).map((p) => String(p.id)).sort()).toEqual([String(id), String(gleich.id)].sort());
      expect(await alleSentinels()).toEqual(vorher);

      // once the foreign records are gone from the test project (this test removes its two sentinels there, by id), the project goes
      await loeschen(request, "AvaFilter", imEigenenFilter.id);
      await loeschen(request, "ScheduleTask", imEigenenVorgang.id);
      expect(await projektLoeschen(request, id)).toEqual({ geloescht: true, grund: null, fremd: [] });
      expect(await lesen("Project", id), "ohne fremden Inhalt ist das eigene Testprojekt gelöscht").toBeNull();
      // the other sentinels (foreign project, same-named and same-marked project with their records) are still exactly as before
      const rest = sentinels.filter(([, sid]) => sid !== String(imEigenenFilter.id) && sid !== String(imEigenenVorgang.id));
      expect(await Promise.all(rest.map(([art, sid]) => lesen(art, sid)))).toEqual(vorher.slice(0, 6));

      // the other branch, as in a data set that is NOT provably a throwaway folder: the run's own records go, the project stays
      id2 = await projektAnlegen(request, NAME_ZWEI);
      await lvAnlegen(request, id2);
      const eigene2 = [...erzeugt.get(id2)];
      const projekt2 = await lesen("Project", id2);
      expect(await projektLoeschen(request, id2, { projektBehalten: true })).toEqual({ geloescht: false, grund: "nicht-isoliert", fremd: [] });
      for (const [art, did] of eigene2) expect(await lesen(art, did), `${art} ${did} des Laufs ist gelöscht`).toBeNull();
      expect(await lesen("Project", id2), "ohne Nachweis der Isolation bleibt das Projekt unverändert stehen").toEqual(projekt2);
      expect(await Promise.all(rest.map(([art, sid]) => lesen(art, sid)))).toEqual(vorher.slice(0, 6));
      // in this proven throwaway data set the emptied project goes with the next, ordinary cleanup — read back through the server
      expect(await projektLoeschen(request, id2)).toEqual({ geloescht: true, grund: null, fremd: [] });
      expect(await lesen("Project", id2), "das zweite Testprojekt ist im isolierten Bestand gelöscht").toBeNull();
    } finally {
      // the sentinels are this test's own records: deleted one by one, by the ids it remembered (answers checked)
      for (const [art, sid] of [...sentinels].reverse()) await loeschen(request, art, sid);
      await projektLoeschen(request, id);
      await projektLoeschen(request, id2);
    }
  });
});
