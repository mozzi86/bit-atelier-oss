// pdf-studio-englisch.spec.js — the English texts of the PDF studio after its dictionary part became lazy (23.12.2026:
// i18nTeile/pdf-anhang-104.js is no longer in the list of i18nTeile/index.js; PdfStudio.jsx adds it at module level).
// Regression for exactly what that move could break: English chosen BEFORE the studio is opened, switching the language while the
// studio is open (both directions), and after a reload in each language. The German side is pdf-studio-anhang-10409.spec.js.
//
// Data: one PDF document of its own in the project "Review Testhaus" of the run's throwaway data folder. The test writes, so it
// runs only where the data set is provably such a folder: mark of scripts/e2e-testdaten-reset.mjs and CI set, and — read-only,
// BEFORE the first write — the project ids the addressed server answers are exactly those in that folder's db.json (the reset
// gives the test project a fresh random id each run). Without that proof the test is skipped and writes nothing. After the write
// it also checks that the new document stands in that file. Cleanup (dokumentAufraeumen) deletes the one document this run created
// and only after two proofs taken right before the DELETE against the same folder: the server addressed still serves it, and the
// document stands in its file under this run's id AND name. Then the answer, a 404 on reading and the disappearance from the file
// are checked. Without the proofs nothing is deleted and the test goes red, so the open document is reported, not hidden.
// The two proofs and the DELETE are separate requests, not one atomic step. The isolation test leaves its second throwaway
// folder in the system temp folder (nothing is deleted there). No screenshots, nothing is written into the repository.
// Network: localhost only.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { Buffer } from "node:buffer";
import { test, expect } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { ERLAUBT_OFFLINE, nurLocalhost } from "./fixtures/massing.js";

const API = "/api/entities";
const PROJEKT = "Review Testhaus";
const MARKE = `E2E-PDF-Englisch-${Date.now().toString(36)}`;
/** File name of the one document this run creates; it carries the run's mark. */
const DATEI = `${MARKE}.pdf`;
/** German key → English text of the lazy part, as shown on the save button and in its tooltip. */
const DE = { knopf: "Im PDF speichern", hinweis: "Alle Anmerkungen sind im PDF gespeichert" };
const EN = { knopf: "Save in PDF", hinweis: "All annotations are saved in the PDF" };

/** The marked throwaway data folder of this run (see kosten-brille.spec.js), or null. */
function markierterOrdner() {
  try {
    if (!process.env.CI || !process.env.BIT_DATA_DIR) return null;
    const echt = fs.realpathSync(process.env.BIT_DATA_DIR);
    const marke = path.join(echt, ".bit-testdaten");
    return !fs.lstatSync(marke).isSymbolicLink() && fs.readFileSync(marke, "utf-8").trim() === echt ? echt : null;
  } catch { return null; }
}

/**
 * Read-only proof, BEFORE anything is written, that the server this run talks to serves the marked folder: the project ids the
 * server answers are exactly the project ids in that folder's db.json, and there is at least one. The reset script gives the test
 * project a fresh random id on every run, so another server (older, or on other data) cannot answer the same set. A name alone
 * proves nothing and is not used here.
 * @returns {Promise<boolean>} false = not proven (the caller must not write)
 */
async function serverNutztOrdner(request, ordner) {
  try {
    const datei = JSON.parse(fs.readFileSync(path.join(ordner, "db.json"), "utf-8"))?.Project;
    const antwort = await request.get(`${API}/Project`);
    if (!antwort.ok() || !Array.isArray(datei) || !datei.length) return false;
    const ids = (/** @type {any[]} */ liste) => liste.map((p) => String(p?.id)).sort().join("\n");
    const server = await antwort.json();
    return Array.isArray(server) && server.length === datei.length && ids(server) === ids(datei);
  } catch { return false; }
}

/**
 * The record of document `id` in the marked folder's data file at this moment.
 * @returns {any|null|undefined} the record; null = the file is readable and holds no such document; undefined = the file could
 *   not be read (not written yet, or half written) — that is neither "there" nor "gone"
 */
function dokumentImBestand(ordner, id) {
  try {
    const db = JSON.parse(fs.readFileSync(path.join(ordner, "db.json"), "utf-8"));
    const liste = db && typeof db === "object" ? db.Document ?? [] : null;
    if (!Array.isArray(liste)) return undefined;
    return liste.find((d) => String(d?.id) === String(id)) ?? null;
  } catch { return undefined; }
}

/** Waits 100 ms (the server writes its file about 120 ms after a change, so the file is polled). */
const kurzWarten = () => new Promise((r) => setTimeout(r, 100));

/**
 * Does the document this run created stand in the marked folder's data file — under its id AND its name `name`, which carries
 * the mark of this run? Polled for up to 6 s.
 * @returns {Promise<boolean>}
 */
async function inWegwerfBestand(ordner, id, name) {
  for (let v = 0; v < 60; v += 1) {
    if (dokumentImBestand(ordner, id)?.name === name) return true;
    await kurzWarten();
  }
  return false;
}

/** After a DELETE: is document `id` gone from the marked folder's data file? Polled for up to 6 s; an unreadable file is not "gone". */
async function ausBestandVerschwunden(ordner, id) {
  for (let v = 0; v < 60; v += 1) {
    if (dokumentImBestand(ordner, id) === null) return true;
    await kurzWarten();
  }
  return false;
}

/**
 * Deletes the ONE document this run created. Fail-closed: a DELETE goes out only after two proofs taken NOW, right before it, and
 * against the SAME folder `ordner` — (1) the server addressed serves `ordner` (read-only comparison of project ids; it could have
 * been replaced since the document was created), (2) the document stands in `ordner`'s data file under id `dokId` and name `name`
 * at this moment. `belegt` (the proof taken after the write) is only the precondition to look at all: without it no request is
 * sent. With it, proof (1) reads the server (one GET); if either proof fails, nothing is deleted and the reason is noted on the
 * test. After the DELETE the answer, a 404 on reading and the disappearance from the folder's file are checked. The proofs and
 * the DELETE are separate requests, not one atomic step.
 * @param {any} request Playwright API request context (or a stub with get/delete)
 * @param {string|null} ordner real path of the marked throwaway folder
 * @param {string|null} dokId id the server answered for the created document
 * @param {string} name file name of the created document (carries the mark of this run)
 * @param {boolean} belegt result of inWegwerfBestand() after the write
 * @param {{annotations: Array<{type: string, description?: string}>}|null} info test info for the note
 * @returns {Promise<"nichts angelegt"|"nicht gelöscht"|"Löschung nicht belegt"|"gelöscht">}
 */
async function dokumentAufraeumen(request, ordner, dokId, name, belegt, info) {
  if (!dokId) return "nichts angelegt";
  const serverPasst = Boolean(belegt && ordner) && await serverNutztOrdner(request, ordner);
  const dokumentPasst = serverPasst && await inWegwerfBestand(ordner, dokId, name);
  if (!dokumentPasst) {
    const grund = !belegt ? "Zuordnung zum Wegwerf-Bestand nach dem Anlegen nicht belegt"
      : !serverPasst ? "der angesprochene Server bedient den Wegwerf-Ordner nicht (mehr)"
        : "das Dokument steht jetzt nicht unter Kennung und Name dieses Laufs im Wegwerf-Ordner";
    info?.annotations.push({ type: "offen", description: `Dokument ${dokId} nicht gelöscht: ${grund}` });
    return "nicht gelöscht";
  }
  const antwort = (await request.delete(`${API}/Document/${dokId}`)).status();
  const lesbar = (await request.get(`${API}/Document/${dokId}`)).status();
  const ausDatei = await ausBestandVerschwunden(ordner, dokId);
  expect.soft([200, 404], `Löschen des Testdokuments ${dokId}: Antwort ${antwort}`).toContain(antwort);
  expect.soft(lesbar, "das Testdokument ist nicht mehr lesbar").toBe(404);
  expect.soft(ausDatei, "das Testdokument steht nicht mehr in der Datei des Wegwerf-Ordners").toBe(true);
  return [200, 404].includes(antwort) && lesbar === 404 && ausDatei ? "gelöscht" : "Löschung nicht belegt";
}

/** A one-page PDF. */
async function testPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([595, 842]).drawText(MARKE, { x: 60, y: 760, size: 22, font });
  return Buffer.from(await doc.save());
}

test("Isolationsnachweis: nur der Ordner des angesprochenen Servers gilt als belegt, ein anderer Wegwerf-Ordner wird ohne Schreibzugriff abgewiesen", async ({ request }) => {
  const ordner = markierterOrdner();
  test.skip(!ordner, "nur im nachweislich isolierten Wegwerf-Datenbestand (BIT_DATA_DIR mit Markierung, CI gesetzt)");
  // this test sends no POST, PUT or DELETE to the server; it only reads, and creates a second throwaway folder of its own
  const anzahl = async (art) => (await (await request.get(`${API}/${art}`)).json()).length;
  const vorher = { projekte: await anzahl("Project"), dokumente: await anzahl("Document") };

  // a second, fresh throwaway folder, made by the reset script itself (it creates and marks a new folder in the system temp
  // folder only, and refuses when a server runs on the ports it is given — so it gets two ports of its own)
  const fremd = path.join(os.tmpdir(), `bit-pdf-englisch-fremd-${Date.now().toString(36)}`);
  expect(fs.existsSync(fremd), "der zweite Ordner ist neu").toBe(false);
  execFileSync(process.execPath, ["scripts/e2e-testdaten-reset.mjs"], { env: { ...process.env, BIT_DATA_DIR: fremd, PORT: "5393", API_PORT: "3393" }, stdio: "pipe" });
  const projekte = (o) => JSON.parse(fs.readFileSync(path.join(o, "db.json"), "utf-8")).Project;
  const testhaus = (o) => projekte(o).find((p) => p.name === PROJEKT)?.id;

  // the assumption behind the comparison: every reset gives the test project a new id
  expect(testhaus(fremd), "der zweite Ordner hat ein Testprojekt").toBeTruthy();
  expect(testhaus(fremd), "jeder Reset vergibt dem Testprojekt eine neue Kennung").not.toBe(testhaus(ordner));

  // the server serves the run's own folder: proven for it, refused for the other one — and nothing was written
  expect(await serverNutztOrdner(request, ordner), "der eigene Ordner ist belegt").toBe(true);
  expect(await serverNutztOrdner(request, fs.realpathSync(fremd)), "ein anderer Wegwerf-Ordner ist nicht belegt").toBe(false);
  expect({ projekte: await anzahl("Project"), dokumente: await anzahl("Document") }, "auf dem Server wurde nichts angelegt oder gelöscht").toEqual(vorher);

  // The cleanup guard, with stubs that record every call (nothing of this reaches the real server).
  const rufe = [];
  // a stub server that answers OTHER project ids than the marked folder holds — a wrong or replaced server
  const fremderServer = {
    delete: async (u) => { rufe.push(`DELETE ${u}`); return { status: () => 200 }; },
    get: async (u) => { rufe.push(`GET ${u}`); return { ok: () => true, status: () => 200, json: async () => [{ id: "anderer-server-1", name: PROJEKT }] }; },
  };
  // without the proof taken after the write, no request goes out at all
  expect(await dokumentAufraeumen(fremderServer, ordner, "nicht-belegt-1", DATEI, false, null), "ohne Nachweis im Bestand wird nicht gelöscht").toBe("nicht gelöscht");
  expect(rufe, "ohne Nachweis im Bestand geht gar keine Anfrage hinaus").toEqual([]);
  expect(await dokumentAufraeumen(fremderServer, ordner, null, DATEI, true, null), "ohne angelegtes Dokument geschieht nichts").toBe("nichts angelegt");
  // document proven in the folder earlier, but the server addressed now is another one: read-only comparison, then no DELETE
  expect(await dokumentAufraeumen(fremderServer, ordner, "belegt-1", DATEI, true, null), "bei gewechseltem Server wird nicht gelöscht").toBe("nicht gelöscht");
  expect(rufe.filter((r) => r.startsWith("DELETE")), "an einen falschen Server geht kein DELETE").toEqual([]);
  expect(rufe.length, "der Abgleich hat den Server nur gelesen").toBeGreaterThan(0);
  // the right server (a stub answering exactly the folder's project ids), but a document that does not stand in the folder now:
  // the second proof fails, and again no DELETE goes out
  const rufe2 = [];
  const passenderServer = {
    delete: async (u) => { rufe2.push(`DELETE ${u}`); return { status: () => 200 }; },
    get: async (u) => { rufe2.push(`GET ${u}`); return { ok: () => true, status: () => 200, json: async () => projekte(ordner) }; },
  };
  expect(await dokumentAufraeumen(passenderServer, ordner, "nicht-im-bestand-1", DATEI, true, null), "ein Dokument, das jetzt nicht im Bestand steht, wird nicht gelöscht").toBe("nicht gelöscht");
  expect(rufe2.filter((r) => r.startsWith("DELETE")), "ohne aktuellen Dokumentnachweis geht kein DELETE hinaus").toEqual([]);
  // the real server, but a folder it does not serve: no DELETE either (the comparison returns before it)
  expect(await dokumentAufraeumen(request, fs.realpathSync(fremd), "belegt-2", DATEI, true, null), "für einen fremden Ordner wird nicht gelöscht").toBe("nicht gelöscht");
  expect({ projekte: await anzahl("Project"), dokumente: await anzahl("Document") }, "auf dem echten Server wurde nichts gelöscht").toEqual(vorher);
});

test("PDF-Studio: englische Texte des nachgeladenen Katalogteils — Englisch vor dem Öffnen, Sprachwechsel bei offenem Studio, nach Neuladen", async ({ page, request }) => {
  const ordner = markierterOrdner();
  test.skip(!ordner, "schreibt ein Dokument: nur im nachweislich isolierten Wegwerf-Datenbestand (BIT_DATA_DIR mit Markierung, CI gesetzt)");
  // no write before this proof: the server addressed must serve exactly the marked folder (read-only comparison of project ids)
  test.skip(!(await serverNutztOrdner(request, ordner)), "Isolation des angesprochenen Servers nicht belegt (Projektkennungen von Server und Wegwerf-Ordner stimmen nicht überein): kein Schreibzugriff");
  test.setTimeout(180000);
  page.setDefaultTimeout(30000);
  let dokId = null;
  let dokBelegt = false; // the created document is proven to stand in the run's own throwaway folder
  const warnungen = [];
  try {
    const projekt = (await (await request.get(`${API}/Project?name=${encodeURIComponent(PROJEKT)}`)).json()).find((p) => p.name === PROJEKT);
    expect(projekt, `Testprojekt ${PROJEKT} im Wegwerf-Bestand`).toBeTruthy();
    const pdf = await testPdf();
    const r = await request.post(`${API}/Document`, { data: { project_id: projekt.id, name: DATEI, mime: "application/pdf", size: pdf.length,
      data: `data:application/pdf;base64,${pdf.toString("base64")}`, uploaded_date: new Date().toISOString() } });
    expect(r.ok(), "Document anlegen").toBeTruthy();
    dokId = (await r.json()).id;
    dokBelegt = await inWegwerfBestand(ordner, dokId, DATEI);
    expect(dokBelegt, "der Server dieses Laufs schreibt in den markierten Wegwerf-Ordner").toBe(true);

    // the cleanup is bound to THIS run's document: the same existing id under another name is not deleted
    // (the DELETE of this stub only records, so none can reach the server; its reads go to the real server)
    const loeschrufe = [];
    const nurLesen = { get: (u) => request.get(u), delete: async (u) => { loeschrufe.push(u); return { status: () => 200 }; } };
    expect(await dokumentAufraeumen(nurLesen, ordner, dokId, "anderer-name.pdf", true, null), "ein Dokument mit anderem Namen wird nicht gelöscht").toBe("nicht gelöscht");
    expect(loeschrufe, "für ein Dokument mit anderem Namen geht kein DELETE hinaus").toEqual([]);
    expect((await request.get(`${API}/Document/${dokId}`)).status(), "das Dokument dieses Laufs steht weiter auf dem Server").toBe(200);

    await nurLocalhost(page);
    page.on("console", (m) => { if ((m.type() === "error" || m.type() === "warning") && !ERLAUBT_OFFLINE.test(m.text())) warnungen.push(m.text()); });
    page.on("pageerror", (e) => warnungen.push(`pageerror ${e}`));

    const knopf = page.getByTestId("pdf-im-pdf-speichern");
    const oeffnen = async () => {
      await page.goto(`/BitAegis?projekt=${encodeURIComponent(PROJEKT)}`);
      await page.getByRole("tab", { name: "PDF-Studio" }).click();
      await page.getByRole("button", { name: new RegExp(MARKE) }).click();
      await expect(knopf).toBeVisible();
    };
    const zeigt = async (texte, wann) => {
      await expect(knopf, `Knopftext ${wann}`).toHaveText(texte.knopf);
      await expect(knopf, `Hinweistext ${wann}`).toHaveAttribute("title", texte.hinweis);
    };

    // --- (1) English chosen before the app starts and before the studio is ever opened ---
    await page.addInitScript(() => { try { if (!window.sessionStorage.getItem("e2e-sprache-gesetzt")) { localStorage.setItem("lang", "en"); window.sessionStorage.setItem("e2e-sprache-gesetzt", "1"); } } catch { /* storage blocked */ } });
    await oeffnen();
    expect(await page.evaluate(() => localStorage.getItem("lang")), "die App läuft auf Englisch").toBe("en");
    await zeigt(EN, "bei Englisch vor dem Öffnen");

    // --- (2) language switched while the studio is open: to German and back ---
    await page.getByRole("button", { name: "Deutsch" }).click();
    await zeigt(DE, "nach dem Wechsel auf Deutsch bei offenem Studio");
    await page.getByRole("button", { name: "English" }).click();
    await zeigt(EN, "nach dem Wechsel zurück auf Englisch bei offenem Studio");

    // --- (3) reload in English (the choice is the app's own stored one now): the studio opens in English again ---
    await oeffnen();
    expect(await page.evaluate(() => localStorage.getItem("lang"))).toBe("en");
    await zeigt(EN, "nach Neuladen auf Englisch");

    // --- (4) German chosen, reload, studio opened in German, then switched to English after opening ---
    await page.getByRole("button", { name: "Deutsch" }).click();
    await oeffnen();
    expect(await page.evaluate(() => localStorage.getItem("lang"))).toBe("de");
    await zeigt(DE, "nach Neuladen auf Deutsch");
    await page.getByRole("button", { name: "English" }).click();
    await zeigt(EN, "nach dem Wechsel auf Englisch, Studio auf Deutsch geöffnet");

    expect(warnungen, `Konsole: ${warnungen.join(" | ")}`).toEqual([]);
  } finally {
    // only the one document this run created, and only after both proofs right before the DELETE (see dokumentAufraeumen).
    // A cleanup that was refused or whose deletion is not proven turns the test red (soft: it must not hide the test's own
    // error): nothing is deleted then, and the open document is reported instead of passing silently.
    const ergebnis = await dokumentAufraeumen(request, ordner, dokId, DATEI, dokBelegt, test.info());
    if (dokId) expect.soft(ergebnis, `Bereinigung des Testdokuments ${dokId} im Wegwerf-Ordner`).toBe("gelöscht");
  }
});
