// Besitzer: 88-08 — nur diese Datei ändern.
//
// English dictionary part of the cost stages after DIN 276:2018-12 3.4 and the
// construction cost ceiling (KostenstaendeKarte in CostControl, @ava/lib/kostenstaende).
// Existing keys ("Kostenberechnung", "Stufe", "Quelle", "Datum" …) are not repeated
// (duplicate guard in tests/unit/i18nAbdeckung.test.js).
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Kostenstände konnten nicht geladen werden": "Cost stages could not be loaded",
  "nicht vereinbart": "not agreed",
  "Aktueller Stand": "Current stage",
  "Betrag (netto)": "Amount (net)",
  "vorläufig": "provisional",
  "erfasst": "recorded",
  "live": "live",
  "Festschreiben": "Freeze",
  "Erfassen": "Record",
  "Betrag (€ netto)": "Amount (€ net)",
  "Kostenrahmen": "Cost framework",
  "Kostenschätzung": "Cost estimate",
  "Kostenvoranschlag": "Pre-tender cost estimate",
  "Kostenanschlag": "Cost quotation",
  "Kostenfeststellung": "Final cost statement",
  "Projektangabe „Kostenschätzung“": "Project field “cost estimate”",
  "Gebäudemodell (Kosten-Tab)": "Building model (cost tab)",
  "Bepreistes LV (Σ Menge × Schätzpreis)": "Priced BoQ (Σ quantity × estimated price)",
  "Vergabe + offener LV-Anschlag": "Award + open BoQ estimate",
  "Abgerechnet + genehmigte Nachträge": "Billed + approved change orders",
};
