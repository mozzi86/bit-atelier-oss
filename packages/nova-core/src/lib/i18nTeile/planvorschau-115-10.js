// 115-10 (D-115-42 / D-115-44): English texts of the plan preview dialog (PlanVorschauDialog.jsx) and of the plan-type register
// (plan/planart.js labels, shown through t()). Format and guard as in every part file (tests/unit/i18nAbdeckung.test.js).
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Planvorschau": "Plan preview",
  "Blatt wird erstellt …": "Building the sheet …",
  "Blatt wie gedruckt": "Sheet as printed",
  "Vorheriges Blatt": "Previous sheet",
  "Nächstes Blatt": "Next sheet",
  "Vorschau konnte nicht gezeichnet werden": "The preview could not be drawn",
  "Die DXF enthält die Zeichnung in Metern und den Plankopf als Text, ohne Blattrahmen.": "The DXF holds the drawing in metres and the title block as text, without the sheet frame.",
  "Format: kleinstes DIN-Blatt, auf das die Zeichnung passt.": "Format: the smallest DIN sheet the drawing fits on.",
  "Planart": "Plan type",
  "Unterschriftsfelder": "Signature boxes",
  "Ebenen in dieser Ausgabe": "Layers in this output",
  "DXF ausgeben": "Export DXF",
  "PDF ausgeben": "Export PDF",
  "Plansatz ausgeben": "Export plan set",
  "Plansatz": "Plan set",
  // plan types (planart.js PLANARTEN)
  "Eingabe (Bauantrag)": "Permit application",
  "Eingabeplanung": "Permit application drawing",
  "Bauvorlage nach BayBO / BauVorlV": "Building submission (BayBO / BauVorlV)",
  "Genehmigung": "Approval",
  "genehmigte Fassung": "approved version",
  "Bestandsplan": "Survey drawing",
  "Entwurfsverfasser": "Design author",
  "Bauvorlageberechtigung / Kammer-Nr.": "Submission authorisation / chamber no.",
  "Gemarkung / Fl.-Nr.": "Cadastral district / plot no.",
  "Bauherr (Datum, Unterschrift)": "Client (date, signature)",
  "Entwurfsverfasser (Datum, Unterschrift)": "Design author (date, signature)",
  "Fachplaner (Datum, Unterschrift)": "Specialist planner (date, signature)",
  "Aktenzeichen Bauaufsicht": "Building authority reference",
  "Genehmigungsvermerk der Bauaufsichtsbehörde": "Approval stamp of the building authority",
  "Aufmaß vom": "Surveyed on",
  "Aufmaß durch": "Surveyed by",
  "Grundlage": "Basis",
  "Fachplaner": "Specialist planner",
  "Vorabzug – nicht zur Ausführung": "Preliminary print – not for construction",
  "Alle Maße am Bau prüfen": "Check all dimensions on site",
  "Bestand nach Aufmaß/Unterlagen – ohne Gewähr": "Existing per survey/documents – without warranty",
  // disciplines (planart.js FACHRICHTUNGEN)
  "Technische Gebäudeausrüstung": "Building services",
};
