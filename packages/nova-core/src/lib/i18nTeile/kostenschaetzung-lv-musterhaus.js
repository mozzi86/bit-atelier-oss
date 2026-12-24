// Musterhaus 07.12.2026: English texts of the cost control card "Kostenschätzung aus dem LV" (KostenschaetzungLvKarte.jsx,
// @ava/lib/kostenschaetzungLv.js) and the live source "LV + reserve" of the cost stages. Keys that exist elsewhere are reused.
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Kostenschätzung aus dem LV (DIN 276)": "Cost estimate from the bill of quantities (DIN 276)",
  "Summen je Kostengruppe aus den LV-Positionen, Reserve und GU-Zuschlag nach den Sätzen des Projekts, Umsatzsteuer je Position.": "Totals per cost group from the bill of quantities, reserve and general contractor surcharge at the project's rates, VAT per item.",
  "Sätze angenommen (Büro-Vorgabe) — mit „Sätze speichern“ für dieses Projekt festlegen; erst dann rechnet die Kostenkontrolle den Kostenvoranschlag mit Reserve.": "Rates assumed (office default) — fix them for this project with “Save rates”; only then does the cost control include the reserve in the pre-tender estimate.",
  "Pos.": "items",
  "Baunebenkosten (im LV)": "Ancillary construction costs (in the bill of quantities)",
  "ohne Kostengruppe": "no cost group",
  "Reserve für Unvorhergesehenes ({p} auf KG 300 + 400 ohne {kg})": "Contingency reserve ({p} on CG 300 + 400 without {kg})",
  "GU-Zuschlag KG 739 ({p} auf KG 300 + 400)": "General contractor surcharge CG 739 ({p} on CG 300 + 400)",
  "weitere Baunebenkosten KG 700 (nicht im LV)": "further ancillary costs CG 700 (not in the bill of quantities)",
  "Gesamtkosten netto": "Total costs net",
  "Gesamtkosten brutto": "Total costs gross",
  "Umsatzsteuer (je Position; ohne USt: {b})": "VAT (per item; without VAT: {b})",
  "KG 200–600 + Reserve (Basis der Kostenschätzung)": "CG 200–600 + reserve (basis of the cost estimate)",
  "Baukostenobergrenze": "Construction cost ceiling",
  "keine Baukostenobergrenze vereinbart (Karte Kostenstände)": "no construction cost ceiling agreed (card Cost stages)",
  "Reserve (%)": "Reserve (%)",
  "Reserve ohne KG (Komma)": "Reserve without CG (comma)",
  "GU-Zuschlag (%)": "GC surcharge (%)",
  "USt für Zuschläge (%)": "VAT on surcharges (%)",
  "weitere KG 700 (€ netto)": "further CG 700 (€ net)",
  "Sätze speichern": "Save rates",
  "Sätze in Prozent zwischen 0 und 100, Beträge als Zahl ≥ 0": "Rates in percent between 0 and 100, amounts as a number ≥ 0",
  "Sätze konnten nicht gespeichert werden": "Rates could not be saved",
  "Reserve und GU-Zuschlag sind Annahmen des Büros; das Festpreisangebot ersetzt den Zuschlag. Nicht enthalten: Grundstück, Grunderwerbsteuer, Notar, Finanzierung.": "Reserve and GC surcharge are office assumptions; the fixed-price offer replaces the surcharge. Not included: plot, real estate transfer tax, notary, financing.",
  "Bepreistes LV + Reserve (wie Kostenschätzung)": "Priced bill of quantities + reserve (as cost estimate)",
};
