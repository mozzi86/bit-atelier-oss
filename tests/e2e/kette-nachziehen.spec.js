// Document chain that follows changes (plan 23.12.2026, part B9): one synthetic project "Prüfmodell A", every kind of change — rate, building
// task, BoQ quantity from another place, design change, savings plan, schedule, scenario, index series — and after each one the same gross
// total in the cost estimate and the savings packages, and the right state per document, without reloading the page. Documents are
// opened as print windows and compared with the total of the cards; each one starts the print dialog once.
//
// In:  the running app with the shipped catalogue (own ports and data folder, tests/e2e/README.md). Out: assertions; the project and the
//      changed index series are removed again. Amounts in euros gross, calculated by hand at the step.
//
// Second and third test: windows swapped only in the model ("Prüfmodell B") and a sketch taken into an empty project ("Prüfmodell C") —
// the note above the documents, the same state from the script, and what removes it.
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test, expect } from "@playwright/test";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";

const API = "/api/entities";

test("Dokumentkette zieht nach: jede Änderung, eine Zahl, passender Stand", async ({ page, request }) => {
  test.setTimeout(240000);
  const lege = async (/** @type {string} */ name, /** @type {any} */ data) => {
    const r = await request.post(`${API}/${name}`, { data });
    expect(r.ok(), `${name}: ${r.status()}`).toBe(true);
    return r.json();
  };
  const aendere = async (/** @type {string} */ name, /** @type {string} */ id, /** @type {any} */ data) => expect((await request.put(`${API}/${name}/${id}`, { data })).ok()).toBe(true);
  const projekt = await lege("Project", { name: "Prüfmodell A", bauaufgabe: { gebaeudeart: "efh", massnahme: "neubau", standard: "mittel" } });
  const pos = (/** @type {any} */ o) => lege("LVPosition", { project_id: projekt.id, unit: "psch", quantity: 1, ust_satz: 0.19, ...o });
  const rohbau = await pos({ oz: "01.01", trade: "Rohbau", short_text: "Rohbau", din276: "331", unit_price: 100000 });
  await pos({ oz: "02.01", trade: "Malerarbeiten", short_text: "Maler", din276: "345", unit_price: 20000 });
  const termin = await lege("ScheduleTask", { project_id: projekt.id, name: "Rohbau", trade: "Rohbau", start_date: "2027-06-01", end_date: "2027-10-31", status: "planned" });
  await lege("ScheduleTask", { project_id: projekt.id, name: "Maler", trade: "Malerarbeiten", start_date: "2028-07-01", end_date: "2028-09-30", status: "planned" });
  const reihe = (await (await request.get(`${API}/Preisindexreihe`)).json()).find((/** @type {any} */ r) => r.index_art === "wohngebaeude" && !r.projekt_override_id);
  expect(reihe, "mitgelieferter Katalog").toBeTruthy();

  try {
    await nurLocalhost(page);
    const konsole = /** @type {string[]} */ ([]);
    page.on("console", (m) => { if (m.type() === "error" && !ERLAUBT_OFFLINE.test(m.text())) konsole.push(m.text()); });
    page.on("pageerror", (e) => konsole.push(`pageerror ${e}`));
    // the print dialog itself cannot be seen from a test: count the calls instead. In the document, not in the window object, and in every
    // window of the context, so a call on the empty start page would not count for the document
    await page.context().addInitScript(() => { window.print = () => { const d = document.documentElement.dataset; d.gedruckt = String(Number(d.gedruckt || 0) + 1); }; });
    await page.goto(`/AVA?projekt=${projekt.id}&tab=control`);
    const t = (/** @type {string} */ id) => page.getByTestId(id);
    const glied = (/** @type {string} */ id) => page.locator(`[data-testid=kst-glied][data-id=${id}]`);
    const lies = async () => Number(await t("kslv-brutto").getAttribute("data-betrag"));
    /** Both cards show the same total. @param {number} [soll] */
    const eineZahl = async (soll) => {
      if (soll !== undefined) await expect(t("kslv-brutto")).toHaveAttribute("data-betrag", String(soll), { timeout: 15000 });
      await expect(t("spk-entwurf")).toHaveAttribute("data-brutto", String(await lies()));
    };
    /** Clicks a button that opens a print window; the window's text without tags. @param {import("@playwright/test").Locator} knopf */
    const druck = async (knopf) => {
      const [fenster] = await Promise.all([page.waitForEvent("popup"), knopf.click()]);
      await expect(fenster.locator("h1")).toBeVisible({ timeout: 15000 });
      await expect(fenster.locator("html")).toHaveAttribute("data-gedruckt", "1", { timeout: 15000 });
      const text = await fenster.locator("body").innerText();
      await fenster.close();
      return text;
    };
    /** The window comes back to the front: changes from elsewhere appear (at most every 5 s). */
    const zurueck = async () => { await page.waitForTimeout(5200); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); };
    const euro = (/** @type {number} */ v) => `${v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

    // 1. start: (100.000 + 20.000) × (1 + 0,10 + 0,12) × 1,19 = 174.216; nothing made yet, no exemption → no request needed
    await expect(t("kst-karte")).toBeVisible({ timeout: 60000 });
    await eineZahl(174216);
    for (const id of ["sparpakete", "lv", "blaetter", "kostenseite", "nachbarn", "bericht"]) await expect(glied(id)).toHaveAttribute("data-status", "nie");
    await expect(glied("befreiung")).toHaveAttribute("data-status", "nicht_noetig");
    await expect(t("spk-leer")).toBeVisible(); // no example plan

    // 2. make the missing ones, one window per click, in the order of the chain
    expect(await druck(t("kst-fehlende"))).toContain("174.216,00 €");
    await expect(t("kst-alle")).toContainText("Kostenseite");
    await expect(t("kst-alle")).toContainText("2 von 4");
    expect(await druck(t("kst-alle"))).toContain("174.216 €");
    await expect(t("kst-alle")).toContainText("3 von 4");
    await druck(t("kst-alle"));
    await expect(t("kst-alle")).toContainText("4 von 4");
    await t("kst-alle").click(); // the report needs PDF files: the card says so
    await expect(t("kst-meldung")).toContainText("PDF");
    for (const id of ["sparpakete", "lv", "blaetter", "kostenseite", "nachbarn"]) await expect(glied(id)).toHaveAttribute("data-status", "aktuell");

    // 3. a rate typed as "12,5": the draft shows in both cards, the state follows after saving. 120.000 × 1,225 × 1,19 = 174.930
    await t("kslv-gu").fill("");
    await t("kslv-gu").pressSequentially("12,5");
    await eineZahl(174930);
    await expect(t("spk-offen")).toBeVisible();
    await expect(glied("lv")).toHaveAttribute("data-status", "aktuell");
    await t("kslv-speichern").click();
    await expect(glied("lv")).toHaveAttribute("data-status", "veraltet");
    await expect(glied("lv").getByTestId("kst-grund")).toContainText("GU 12 %, USt 19 % → GU 12,5 %, USt 19 %");
    await expect(glied("nachbarn")).toHaveAttribute("data-status", "aktuell");
    await expect(t("spk-offen")).toHaveCount(0);

    // 4. the budget limit typed "170.000" and not saved stays while another card is saved; the reserve follows the building task:
    //    120.000 × (1 + 0,20 + 0,125) × 1,19 = 189.210
    await t("spk-plan").click();
    await t("spe-deckel").pressSequentially("170.000");
    await t("spe-deckel").press("Enter");
    await t("bau-massnahme").selectOption("sanierung");
    await t("bau-speichern").click();
    await eineZahl(189210);
    await expect(t("spe-deckel")).toHaveValue("170000");
    await expect(t("spk-offen")).toHaveAttribute("data-offen", "plan");
    await t("bau-massnahme").selectOption("neubau");
    await t("bau-speichern").click();
    await eineZahl(174930);

    // 5. design change: the shell 0,9 instead of 1 → (90.000 + 20.000) × 1,225 × 1,19 = 160.352,50, in the estimate as well
    await t("spe-neu-basis").click();
    await t("spe-basis").getByTestId("spe-oz").selectOption(`id:${rohbau.id}`);
    await t("spe-basis").getByTestId("spe-menge").pressSequentially("0,9");
    await t("spe-basis").getByTestId("spe-menge").press("Enter");
    await eineZahl(160352.5);
    await expect(t("kslv-basis")).toHaveAttribute("data-differenz", "-14577.5"); // −10.000 × 1,225 × 1,19
    // printing stores the draft first
    const seite = await druck(t("spk-drucken"));
    expect(seite).toContain("160.353 €");
    await expect(t("spk-offen")).toHaveCount(0);
    expect((await (await request.get(`${API}/Project/${projekt.id}`)).json()).sparpakete).toMatchObject({ deckel_brutto: 170000, basis: [{ position_id: rohbau.id, oz: "01.01", quantity: 0.9 }] });
    await expect(glied("kostenseite")).toHaveAttribute("data-status", "aktuell");
    const lv = await druck(t("kslv-drucken"));
    expect(lv).toContain("160.352,50 €");
    expect(lv).toContain("LV: 1 psch");

    // the client's name is on the neighbours' sheet and the report, not on the cost documents
    await aendere("Project", projekt.id, { client: "Bauherr A" });
    await zurueck();
    await expect(glied("nachbarn").locator("[data-eingabe=bauherr]")).toContainText("leer → Bauherr A");
    await expect(glied("nachbarn")).not.toContainText("wegen"); // no exemption, so no request to name as the reason
    for (const id of ["lv", "blaetter", "kostenseite"]) await expect(glied(id)).toHaveAttribute("data-status", "aktuell");
    await druck(glied("nachbarn").getByTestId("kst-erzeugen"));
    await expect(glied("nachbarn")).toHaveAttribute("data-status", "aktuell");

    // 6. a unit price changed elsewhere (script, second tab): (0,9 × 110.000 + 20.000) × 1,225 × 1,19 = 173.472,25
    await aendere("LVPosition", rohbau.id, { unit_price: 110000 });
    await zurueck();
    await eineZahl(173472.25);
    await expect(glied("lv").locator("[data-eingabe=lv]")).toContainText("120.000 € netto → 2 Positionen, 130.000 € netto");

    // 7. price escalation: preview first, then counted in; scenario, schedule and index series change one number in all cards
    await t("ps-preisstand").fill("2026-08");
    await eineZahl(173472.25);
    await t("ps-speichern").click();
    await expect(t("kslv-steigerung")).toBeVisible({ timeout: 15000 });
    await eineZahl();
    const mittel = await lies();
    // 99.000 × 1,043 + 20.000 × 1,087849 = 125.013,98; × 1,225 × 1,19 = 182.239,13
    expect(mittel).toBe(182239.13);
    await t("ps-szenario").selectOption("hoch");
    await expect.poll(lies).toBeGreaterThan(mittel); // the draft already
    await eineZahl();
    await t("ps-speichern").click();
    await expect(t("ps-offen")).toHaveCount(0);
    const hoch = await lies();
    expect(await druck(t("kslv-drucken"))).toContain(euro(hoch));
    await expect(glied("lv")).toHaveAttribute("data-status", "aktuell");
    await aendere("ScheduleTask", termin.id, { start_date: "2028-06-01", end_date: "2028-10-31" });
    await zurueck();
    await expect(glied("lv").locator("[data-eingabe=ps_termine]")).toBeVisible();
    await eineZahl();
    const spaeter = await lies();
    expect(spaeter).toBeGreaterThan(hoch);
    await aendere("Preisindexreihe", reihe.id, { punkte: [...reihe.punkte, { periode: "2026-11", wert: 150, prognose: false }] });
    await zurueck();
    await expect(glied("lv").locator("[data-eingabe=ps_reihe]")).toContainText("08/2026: 141,7 → Wohngebäude, 11/2026: 150");
    await eineZahl();
    expect(await lies()).toBeGreaterThan(spaeter);

    // 8. a cost stage recorded here reaches the print of the other card
    await page.locator("[data-testid=ks-zeile][data-stufe=kostenrahmen]").getByTestId("ks-erfassen").click();
    await t("ks-betrag").fill("123.456,78");
    await t("ks-speichern").click();
    await expect(page.locator("[data-testid=ks-zeile][data-stufe=kostenrahmen]")).toHaveAttribute("data-betrag", "123456.78");
    await expect(glied("kostenseite").locator("[data-eingabe=kostenstaende]")).toBeVisible();

    // 9. all outdated again: BoQ, then cost page; both with the total of the cards
    const ende = await lies();
    await expect(t("kst-alle")).toContainText("(2)");
    expect(await druck(t("kst-alle"))).toContain(euro(ende));
    const neu = await druck(t("kst-alle"));
    expect(neu).toContain(`${Math.round(ende).toLocaleString("de-DE")} €`);
    expect(neu).toContain("123.457 €");
    await expect(t("kst-meldung")).toContainText("2 Dokumente");
    for (const id of ["sparpakete", "lv", "blaetter", "kostenseite", "nachbarn"]) await expect(glied(id)).toHaveAttribute("data-status", "aktuell");
    await page.reload();
    await expect(glied("kostenseite")).toHaveAttribute("data-status", "aktuell", { timeout: 60000 });
    await eineZahl(ende);
    expect(konsole, konsole.join(" | ")).toEqual([]);
  } finally {
    await aendere("Preisindexreihe", reihe.id, { punkte: reihe.punkte });
    for (const name of ["LVPosition", "ScheduleTask", "KostenStand"]) {
      for (const x of await (await request.get(`${API}/${name}?project_id=${projekt.id}`)).json()) await request.delete(`${API}/${name}/${x.id}`);
    }
    await request.delete(`${API}/Project/${projekt.id}`);
  }
});

// ---- Comparison of model and BoQ (plan PLAN-MODELLABGLEICH-2026-12-23.md § 7) -----------------------------------------------------------

/** What the script says about the project, from the same server (dokumentkette.mjs stand --json). @param {string} projektId */
const skriptStand = async (projektId) => {
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/dokumentkette.mjs", "stand", projektId, "--json"],
    { cwd: fileURLToPath(new URL("../../", import.meta.url)), env: { ...process.env, BIT_API: `http://localhost:${Number(process.env.API_PORT) || 3001}/api` } });
  return JSON.parse(stdout).modellabgleich;
};
/** Console errors of the page except the ones allowed. @param {import("@playwright/test").Page} page @param {RegExp} [auch] */
const konsolenWache = (page, auch) => {
  const fehler = /** @type {string[]} */ ([]);
  page.on("console", (m) => { if (m.type() === "error" && !ERLAUBT_OFFLINE.test(m.text()) && !auch?.test(m.text())) fehler.push(m.text()); });
  page.on("pageerror", (e) => fehler.push(`pageerror ${e}`));
  return fehler;
};
/** The window comes back to the front: changes from elsewhere appear (at most every 5 s). @param {import("@playwright/test").Page} page */
const fensterZurueck = async (page) => { await page.waitForTimeout(5200); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); };
/** @param {import("@playwright/test").APIRequestContext} request @param {string} id */
const projektLoeschen = async (request, id) => {
  for (const name of ["LVPosition", "BimModel", "BuildingComplex"]) {
    for (const x of await (await request.get(`${API}/${name}?project_id=${id}`)).json()) await request.delete(`${API}/${name}/${x.id}`);
  }
  await request.delete(`${API}/Project/${id}`);
};

test("Fenstertausch nur im Modell: Hinweis über den Dokumenten, bis jemand das LV geprüft hat", async ({ page, request }) => {
  test.setTimeout(240000);
  const lege = async (/** @type {string} */ name, /** @type {any} */ data) => { const r = await request.post(`${API}/${name}`, { data }); expect(r.ok(), name).toBe(true); return r.json(); };
  const aendere = async (/** @type {string} */ name, /** @type {string} */ id, /** @type {any} */ data) => expect((await request.put(`${API}/${name}/${id}`, { data })).ok()).toBe(true);
  /** Four windows in the wall _idx 1. @param {string} typeId @param {number} [versatz] metres along the wall */
  const fenster = (typeId, versatz = 0) => [1, 2, 3, 4].map((i) => ({ kind: "window", typeId, wallIdx: 1, u: i * 3 - 1 + versatz, _idx: 10 + i }));
  const projekt = await lege("Project", { name: "Prüfmodell B", bauaufgabe: { gebaeudeart: "efh", massnahme: "neubau", standard: "mittel" } });
  const lv = await lege("LVPosition", { project_id: projekt.id, oz: "01.01", trade: "Fenster", short_text: "Fenster", din276: "334", unit: "psch", quantity: 1, unit_price: 100000, ust_satz: 0.19 });
  const modell = await lege("BimModel", { project_id: projekt.id, storeys: 1, storeyHeight: 3, footprintM: [{ x: 0, z: 0 }, { x: 14, z: 0 }, { x: 14, z: 8 }, { x: 0, z: 8 }],
    autoFenster: { aus: true }, entranceCfg: { enabled: false }, customWindows: fenster("triple"),
    customWalls: [{ a: { x: 0, z: 4 }, b: { x: 14, z: 4 }, level: 0, thickness: 0.3, height: 3, _idx: 1 }] });
  try {
    await nurLocalhost(page);
    const konsole = konsolenWache(page, /500/); // 500 = the model that cannot be read in step 6
    await page.context().addInitScript(() => { window.print = () => {}; });
    await page.goto(`/AVA?projekt=${projekt.id}&tab=control`);
    const t = (/** @type {string} */ id) => page.getByTestId(id);
    const glied = (/** @type {string} */ id) => page.locator(`[data-testid=kst-glied][data-id=${id}]`);
    /** App and script name the same state. @param {string} soll */
    const zustand = async (soll) => { await expect(t("kst-modell")).toHaveAttribute("data-status", soll, { timeout: 60000 }); expect((await skriptStand(projekt.id)).status).toBe(soll); };
    const druck = async (/** @type {import("@playwright/test").Locator} */ knopf) => {
      const [f] = await Promise.all([page.waitForEvent("popup"), knopf.click()]);
      await expect(f.locator("h1")).toBeVisible({ timeout: 15000 });
      await f.close();
    };
    // 100.000 × (1 + 0,10 + 0,12) × 1,19 = 145.180
    const brutto = () => expect(t("kslv-brutto")).toHaveAttribute("data-betrag", "145180", { timeout: 15000 });

    // 1. an existing project starts grey, without a warning
    await zustand("nie");
    await expect(t("kst-modell")).toContainText("LV noch nicht mit dem Modell abgeglichen");
    await expect(t("kst-lv-ungeprueft")).toHaveCount(0);
    await druck(glied("lv").getByTestId("kst-erzeugen"));
    await expect(glied("lv")).toHaveAttribute("data-status", "aktuell");
    await zustand("nie"); // a print confirms nothing
    await t("kst-lv-geprueft").click();
    await zustand("gleich");
    await expect(t("kst-lv-geprueft")).toHaveCount(0);

    // 2. moved windows, camera, furniture: no note
    await aendere("BimModel", modell.id, { customWindows: fenster("triple", 0.2), kamera: { x: 1 }, moebel_layer: { a: 1 } });
    await fensterZurueck(page);
    await expect(t("kette-ladefehler")).toHaveCount(0);
    await zustand("gleich");

    // 3. the swap: before → after, the costs and the documents stay as they are
    await aendere("BimModel", modell.id, { customWindows: fenster("double") });
    await fensterZurueck(page);
    await zustand("anders");
    await expect(t("kst-modell")).toContainText("Modell geändert, LV prüfen");
    await expect(t("kst-modell-aenderung")).toHaveText(["Fenster: 4 × Dreiflügelig 2,70 × 1,40 m → 4 × Zweiflügelig 1,80 × 1,40 m"]);
    await brutto();
    await expect(glied("lv")).toHaveAttribute("data-status", "aktuell");
    await expect(glied("lv").getByTestId("kst-modell-neuer")).toBeVisible();
    await expect(glied("nachbarn").getByTestId("kst-modell-neuer")).toHaveCount(0); // not made from the BoQ
    await expect(t("kst-lv-ungeprueft")).toBeVisible();

    // 4. swapped back: gone; swapped again: back
    await aendere("BimModel", modell.id, { customWindows: fenster("triple") });
    await fensterZurueck(page);
    await zustand("gleich");
    await aendere("BimModel", modell.id, { customWindows: fenster("double") });
    await fensterZurueck(page);
    await zustand("anders");

    // 5. all outdated documents made again: the note stays
    await aendere("LVPosition", lv.id, { short_text: "Fenster mit Einbau" });
    await fensterZurueck(page);
    await expect(glied("lv")).toHaveAttribute("data-status", "veraltet");
    await druck(t("kst-alle"));
    await expect(glied("lv")).toHaveAttribute("data-status", "aktuell");
    await zustand("anders");

    // 6. a model that cannot be read is "not known", neither "none" nor "unchanged"
    await page.route(`**${API}/BimModel?**`, (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Testfehler" }) }));
    await fensterZurueck(page);
    await expect(t("kst-modell")).toHaveAttribute("data-status", "unbekannt", { timeout: 15000 });
    await expect(t("kst-modell")).toContainText("nicht bestimmbar");
    await expect(t("kst-lv-geprueft")).toHaveCount(0);
    await page.unroute(`**${API}/BimModel?**`);
    await fensterZurueck(page);
    await zustand("anders");

    // 7. "LV öffnen" leads to the BoQ, "LV geprüft" removes the note, also after a reload
    await t("kst-lv-oeffnen").click();
    await expect(page).toHaveURL(/tab=lv/);
    await page.goBack();
    await zustand("anders");
    await t("kst-lv-geprueft").click();
    await zustand("gleich");
    await page.reload();
    await zustand("gleich");
    await brutto();
    expect(konsole, konsole.join(" | ")).toEqual([]);
  } finally { await projektLoeschen(request, projekt.id); }
});

test("Skizze ins leere Projekt: LV und Modell gelten als abgeglichen, auch nach Öffnen und Speichern im Studio", async ({ page, request }) => {
  test.setTimeout(240000);
  const projekt = await (await request.post(`${API}/Project`, { data: { name: "Prüfmodell C", bauaufgabe: { gebaeudeart: "efh", massnahme: "neubau", standard: "mittel" } } })).json();
  const stand = page.getByTestId("kst-modell");
  try {
    await page.setViewportSize({ width: 1400, height: 1000 });
    await nurLocalhost(page);
    const konsole = konsolenWache(page);
    await page.goto(`/AVA?projekt=${projekt.id}&tab=control`);
    await expect(page.locator("[data-testid=kst-glied]").first()).toBeVisible({ timeout: 60000 });
    await expect(stand).toHaveCount(0); // no model, no line
    await page.getByTestId("sklv-uebernehmen").click();
    await expect(stand).toHaveAttribute("data-status", "gleich", { timeout: 30000 });

    await page.goto(`/ComplexDesigner?projekt=${projekt.id}&tab=bim`);
    await expect(page.getByTestId("bim-speicher")).toHaveAttribute("data-bereit", "1", { timeout: 90000 });
    const speichern = async () => {
      await page.getByTestId("entwurf-speichern").click();
      await expect(page.getByTestId("entwurf-status")).toHaveAttribute("data-sauber", "1", { timeout: 30000 });
      await page.waitForTimeout(2000); // writes that do not wait for "Speichern"
    };
    await speichern();
    expect((await skriptStand(projekt.id)).status).toBe("gleich");
    // a clean draft may write nothing, so the studio really stores twice: a wall more, then the same model again without it
    const waende = async () => ((await (await request.get(`${API}/BimModel?project_id=${projekt.id}`)).json())[0].customWalls || []).length;
    const vorher = await waende();
    await page.waitForFunction(() => Boolean(/** @type {any} */ (window).bitApi));
    await page.evaluate(() => /** @type {any} */ (window).bitApi.wand({ a: { x: 40, z: 0 }, b: { x: 46, z: 0 }, level: 0 }));
    await expect(page.getByTestId("entwurf-status")).toHaveAttribute("data-sauber", "0", { timeout: 10000 });
    await speichern();
    expect(await waende()).toBe(vorher + 1);
    expect((await skriptStand(projekt.id)).status).toBe("anders");
    expect((await page.evaluate(() => /** @type {any} */ (window).bitApi.rueckgaengig())).ok).toBe(true);
    await expect(page.getByTestId("entwurf-status")).toHaveAttribute("data-sauber", "0", { timeout: 10000 });
    await speichern();
    expect(await waende()).toBe(vorher);
    await page.goto(`/AVA?projekt=${projekt.id}&tab=control`);
    await expect(stand).toHaveAttribute("data-status", "gleich", { timeout: 60000 });
    expect((await skriptStand(projekt.id)).status).toBe("gleich");
    expect(konsole, konsole.join(" | ")).toEqual([]);
  } finally { await projektLoeschen(request, projekt.id); }
});
