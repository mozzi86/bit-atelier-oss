import { bueroZeile } from "@core/lib/bueroProfil.js";
// planPaket — the package "Alle Formate" of the BIM studio (23.12.2026): one ZIP with the plan set as PDF, a DXF per floor plan and
// section, the model as IFC and a LIESMICH.txt that names what is inside and — never silently — what is NOT, with the reason.
//
// Why no DXF of elevations and isometry: their hidden edges are covered by white faces in the PDF. A DXF knows no covering order, it
// would show the hidden edges (and the old DXF path turned the white faces into grey SOLIDs) — a wrong drawing is worse than none.
// The DXF comes from the very sheet graphics of the plan set (dxfPlaene.js), there is no second drawing routine.
//
// In:  the built plan set ({satz, blaetter, massstab, modellstand, planart, kettenFehler} of BitBimStudio plansatzErstellen), the IFC
//      ({text, hinweise} or {fehler}), the saved 2D views (only named as missing), project name, date, translator for the status line.
// Out: planPaket() → {bytes, name, dateien, fehlt, meldung}. File names and LIESMICH.txt are German. Pure: no DOM, no React, no I/O.
//      Loaded lazily by the studio (fflate and the text stay out of its chunk).
import { zipSync, strToU8 } from "fflate";
import { grundrissDxfDaten, dxfDatei } from "@designer/lib/dxfPlaene.js";
import { DXF_GRUND_KANTEN, DXF_GRUND_TEXTBLATT } from "@designer/lib/modellBlaetter.js";
import { modellstandText, vermerkZeilen } from "@core/lib/zeigen/planStand.js";

/**
 * @typedef {{grafik: any, planinhalt: string, massstab: number, ableitungsVermerk?: string|null}} PaketBlatt sheet of the plan set
 * @typedef {{blatt: string, format: string, grund: string}} Fehlt what the package does not hold, and why
 */

/** DWG is phase 128 (own writer); the text stands on the page, in the package and in the plan. */
export const DWG_GRUND = "eigener DWG-Schreiber in Vorbereitung";

/** Why a saved 2D view is not in the package: it has its own scale, layers and lens, the package holds the plan set. */
const AUSSCHNITT_GRUND = "eigener Maßstab und eigene Ebenen, nicht Teil des Plansatzes; einzeln über die Seite „Pläne“ ausgeben";

/** Replacements for characters a file name should not carry; other accents are dropped by NFD. */
const UMSCHRIFT = /** @type {Record<string, string>} */ ({ "ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss" });

/**
 * A text as part of a file name: umlauts written out, accents dropped, everything outside [A-Za-z0-9_-] → "_".
 * @param {string} text e.g. "Ansicht Süd"
 * @returns {string} e.g. "Ansicht_Sued"; "" for a text without a usable character
 */
export function dateiTeil(text) {
  return String(text ?? "").normalize("NFC").replace(/[äöüÄÖÜß]/g, (c) => UMSCHRIFT[c]).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Local calendar day, ISO form. @param {Date} d @returns {string} */
const tag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Name of the ZIP.
 * @param {string} projekt project name ("" → "Projekt") @param {Date} datum
 * @returns {string} e.g. "Pruefmodell_A_Plaene_2026-12-23.zip"
 */
export function paketName(projekt, datum) {
  return `${dateiTeil(projekt) || "Projekt"}_Plaene_${tag(datum)}.zip`;
}

/**
 * Builds the package.
 * @param {{projekt: string, datum: Date, satz: {bytes: Uint8Array, blaetter: Array<{planinhalt: string, format: string}>, vermerk: boolean},
 *   blaetter: PaketBlatt[], massstab: number, modellstand: any, planart?: any, kettenFehler?: number,
 *   ausschnitte?: Array<{titel: string, typ: string}>, ifc: {text: string, hinweise: string[]} | {fehler: string}, t?: (s: string) => string}} e
 *   massstab = scale denominator of the set (50 | 100); planart = title-block content (planartKopf) or null; kettenFehler = dimension
 *   chains that do not add up; ausschnitte = saved 2D views (ausschnittBlaetter), each named under "Nicht enthalten"; t = translator of the status line only
 * @returns {{bytes: Uint8Array, name: string, dateien: string[], fehlt: Fehlt[], meldung: string}} dateien = paths inside the ZIP
 */
export function planPaket({ projekt, datum, satz, blaetter, massstab, modellstand, planart = null, kettenFehler = 0, ausschnitte = [], ifc, t = (s) => s }) {
  const basis = dateiTeil(projekt) || "Projekt";
  /** @type {import("fflate").Zippable} */
  const inhalt = {};
  /** @type {Array<{pfad: string, was: string}>} */
  const liste = [];
  /** @type {Fehlt[]} */
  const fehlt = [];
  /** @type {Fehlt[]} sheets that should have a DXF but got none */
  const dxfFehler = [];
  const dazu = (/** @type {string} */ pfad, /** @type {Uint8Array} */ bytes, /** @type {string} */ was, /** @type {0|6} */ level) => { inhalt[pfad] = [bytes, { level, mtime: datum }]; liste.push({ pfad, was }); };

  dazu(`PDF/${basis}_Plansatz_1-${massstab}.pdf`, satz.bytes, `Plansatz, ${satz.blaetter.length} Blätter: ${satz.blaetter.map((b, i) => `${i + 1} ${b.planinhalt} (${b.format})`).join(", ")}`, 0);

  let nDxf = 0;
  blaetter.forEach((b, i) => {
    // the studio names its sheets with fixed German words ("Grundriss EG", "Schnitt A-A", "Ansicht Süd"); isometry and exposé follow
    const istGrundriss = /^Grundriss\b/.test(b.planinhalt);
    if (!istGrundriss && !/^Schnitt\b/.test(b.planinhalt)) {
      fehlt.push({ blatt: b.planinhalt, format: "DXF", grund: /^Expos/.test(b.planinhalt) ? DXF_GRUND_TEXTBLATT : DXF_GRUND_KANTEN });
      return;
    }
    try {
      const daten = grundrissDxfDaten(b.grafik, { massstab: b.massstab, projekt, modellstand, ableitungsVermerk: b.ableitungsVermerk ?? null, planart, blattName: b.planinhalt, nurBauteilFuellung: true, schnitt: !istGrundriss });
      if (daten.leer) throw new Error("keine Zeichnung auf diesem Blatt");
      const { bytes, uebersprungen } = dxfDatei(daten);
      dazu(`DXF/${String(i + 1).padStart(2, "0")}_${dateiTeil(b.planinhalt)}.dxf`, bytes,
        `${b.planinhalt}, R12, Meter${istGrundriss ? "; Öffnungen als Umriss auf A_OEFFNUNG, die Wandfüllung läuft darunter durch" : "; Linien hinter der Schnittebene können sich überlagern"}${uebersprungen ? `; ${uebersprungen} Objekt(e) ohne gültige Koordinaten ausgelassen` : ""}`, 6);
      nDxf += 1;
    } catch (e) {
      const f = { blatt: b.planinhalt, format: "DXF", grund: String(/** @type {any} */ (e)?.message || e) };
      fehlt.push(f); dxfFehler.push(f);
    }
  });

  const ifcFehler = "fehler" in ifc ? ifc.fehler : null;
  if ("fehler" in ifc) fehlt.push({ blatt: "Modell", format: "IFC", grund: ifc.fehler });
  else dazu(`IFC/${basis}.ifc`, strToU8(ifc.text), "Gebäudemodell", 6);
  fehlt.push({ blatt: "alle Blätter", format: "DWG", grund: DWG_GRUND });
  for (const a of ausschnitte) fehlt.push({ blatt: `Ausschnitt „${a.titel}“`, format: a.typ === "grundriss" ? "PDF und DXF" : "PDF", grund: AUSSCHNITT_GRUND });
  fehlt.push({ blatt: "Bauteilzeichnungen", format: "alle Formate", grund: "Ausgabe im Komplex-Designer, Reiter „Bauteilzeichnungen“" });
  fehlt.push({ blatt: "PDFs der Planliste", format: "PDF", grund: "abgelegte Dateien; einzeln über die Seite „Pläne“ öffnen" });

  const vermerk = vermerkZeilen(modellstand);
  const hinweise = "fehler" in ifc ? [] : ifc.hinweise;
  const zeilen = [
    `Pläne ${projekt || "Projekt"}`,
    ...(bueroZeile ? ["BIT-Atelier · "+bueroZeile] : []),
    `Datum: ${datum.toLocaleDateString("de-DE")}`,
    `Maßstab der Blätter: 1:${massstab}`,
    `Modellstand: ${modellstandText(modellstand)}`,
    ...(vermerk ? [`Achtung: ${vermerk.titel}`, ...vermerk.zeilen.map((z) => `  ${z}`)] : []),
    "", "Inhalt", ...liste.map((d) => `- ${d.pfad}: ${d.was}`),
    "", "Nicht enthalten", ...fehlt.map((f) => `- ${f.blatt}, ${f.format}: ${f.grund}`),
    ...(hinweise.length ? ["", "Hinweise zum IFC", ...hinweise.map((h) => `- ${h}`)] : []),
    ...(kettenFehler ? ["", `Achtung: ${kettenFehler} Maßkette(n) gehen nicht auf das Gesamtmaß auf.`] : []),
  ];
  // BOM + CRLF: the Windows editor then reads the umlauts and line ends right
  inhalt["LIESMICH.txt"] = [strToU8(`\ufeff${zeilen.join("\r\n")}\r\n`), { level: 6, mtime: datum }];

  const meldung = [
    t("Paket erstellt: Plansatz-PDF mit {{n}} Blättern, {{d}} DXF.").replace("{{n}}", String(satz.blaetter.length)).replace("{{d}}", String(nDxf)),
    ifcFehler ? t("IFC fehlt: {{grund}}").replace("{{grund}}", ifcFehler) : t("IFC enthalten."),
    dxfFehler.length ? t("DXF fehlt für: {{liste}}").replace("{{liste}}", dxfFehler.map((f) => f.blatt).join(", ")) : "",
    kettenFehler ? t("Achtung: {{n}} Maßkette(n) gehen nicht auf das Gesamtmaß auf.").replace("{{n}}", String(kettenFehler)) : "",
    satz.vermerk ? t("Mit Vermerk „enthält ungeprüfte KI-Änderungen“.") : "",
    t("Was nicht enthalten ist, steht in LIESMICH.txt."),
  ].filter(Boolean).join(" ");
  return { bytes: zipSync(inhalt), name: paketName(projekt, datum), dateien: ["LIESMICH.txt", ...liste.map((d) => d.pfad)], fehlt, meldung };
}
