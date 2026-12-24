// 23.12.2026: English texts of the page "Pläne" (src/pages/Plaene.jsx), of the plan wish (planWunsch.js: messages of the BIM studio for
// a link that no longer fits), of the package "Alle Formate" and of the link into "PDF & Ablage". German source text = key.
//
// LAZY part (size budget of the entry chunk): NOT listed in ./index.js. Plaene.jsx, ComplexDesigner.jsx (for the studio) and
// BitAegis.jsx import it and call englischErgaenzen(EN) of ../i18n.jsx once. Only the menu title "Pläne" lives in ../i18n.jsx.
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  "Leistungsphasen im Projekt": "Project service phases",
  "Nur LPH 1–3": "Phases 1–3 only",
  "Die Auswahl gilt für dieses Projekt. Ausgeblendete Pläne bleiben gespeichert. Der Gesamtexport bleibt vollständig.": "This selection applies to this project. Hidden drawings remain saved and are included in the full export.",
  "Speichern …": "Saving …",
  "Auswahl konnte nicht gespeichert oder neu geladen werden. Bitte erneut laden.": "Could not save or reload the selection. Please reload the page.",
  "Die Leistungsphase aus der Planliste hat Vorrang. Sonst entscheiden Titel und Blattart.": "The phase in the drawing register takes precedence. Otherwise, the title and sheet type determine the phase.",
  "Ausgeblendete Einträge": "Hidden entries",
  "Noch keine Pläne in dieser Leistungsphase.": "No drawings in this phase yet.",
  "Nach Leistungsphase": "By service phase",
  "Nach Quelle": "By source",
  "Ohne Zuordnung": "Unassigned",
  "Leistungsphase in der Planliste prüfen": "Check the phase in the drawing register",
  "Objektüberwachung": "Site supervision",
  "Bestandspläne, Grundstück": "Existing conditions, site",
  "Varianten, Vorentwürfe": "Options, preliminary designs",
  "Grundrisse, Schnitte, Ansichten": "Floor plans, sections, elevations",
  "Bauantragspläne": "Permit drawings",
  "Werkpläne, Details": "Construction drawings, details",
  "Ausschreibungspläne": "Tender drawings",
  "Vergabeunterlagen": "Contract award documents",
  "Baustellen- und Revisionspläne": "Site and as-built drawings",
  "Bestandsdokumentation": "As-built documentation",
  // plan wish (planWunsch.js planWunschZiel)
  "Dieses Geschoss gibt es im Modell nicht mehr.": "This storey no longer exists in the model.",
  "Diesen Ausschnitt gibt es nicht mehr.": "This saved view no longer exists.",
  "DXF gibt es nur für Ausschnitte eines Grundrisses.": "DXF is only available for saved views of a floor plan.",
  "Dieses Blatt gibt es im Plansatz dieses Modells nicht.": "The plan set of this model does not have this sheet.",
  "Diesen Plan kennt das Studio nicht.": "The studio does not know this plan.",
  // package "Alle Formate" (planPaket.js, PlanVorschauDialog.jsx) and the IFC offer of the studio
  "Alle Formate (ZIP)": "All formats (ZIP)",
  "Paket ausgeben": "Export package",
  "Das Paket enthält diesen Plansatz als PDF, jeden Grundriss und Schnitt als DXF und das Modell als IFC. Ansichten, Isometrie und Exposé gibt es nur im PDF, DWG noch nicht. Gespeicherte Ausschnitte sind nicht dabei. Die Liste steht in LIESMICH.txt.":
    "The package holds this plan set as PDF, every floor plan and section as DXF and the model as IFC. Elevations, isometry and exposé are in the PDF only, DWG is not available yet. Saved 2D views are not included. The list is in LIESMICH.txt.",
  "Paket erstellt: Plansatz-PDF mit {{n}} Blättern, {{d}} DXF.": "Package created: plan set PDF with {{n}} sheets, {{d}} DXF.",
  "IFC enthalten.": "IFC included.",
  "IFC fehlt: {{grund}}": "IFC missing: {{grund}}",
  "DXF fehlt für: {{liste}}": "DXF missing for: {{liste}}",
  "Was nicht enthalten ist, steht in LIESMICH.txt.": "What is not included is listed in LIESMICH.txt.",
  "Paket fehlgeschlagen": "Package failed",
  "IFC-Export fehlgeschlagen": "IFC export failed",
  "Öffnung nicht enthalten": "Opening not included",
  "Modell bereit für den IFC-Export": "Model ready for the IFC export",
  "IFC herunterladen": "Download IFC",
  // page (Plaene.jsx, PlanTabelle.jsx, planUebersicht.js, modellBlaetter.js)
  "Aus dem Modell": "From the model",
  "Gespeicherte Ausschnitte": "Saved 2D views",
  "aus dem Modell": "from the model",
  "Modell seit der Ablage geändert": "model changed since filing",
  "ungespeicherter Entwurf": "unsaved draft",
  "Für dieses Projekt liegt ein ungespeicherter Entwurf vor. Die Liste zeigt das gespeicherte Modell, das BIM-Studio zeichnet den Entwurf: Blätter und Inhalt können abweichen.":
    "This project has an unsaved draft. The list shows the stored model, the BIM studio draws the draft: sheets and content can differ.",
  "Entwurf im BIM-Studio öffnen": "Open the draft in the BIM studio",
  "Formate": "Formats",
  "Gebäudeschnitt": "Section",
  "Fassadenansicht": "Elevation",
  "Plansatz als PDF": "Plan set as PDF",
  "Modell als IFC": "Model as IFC",
  "eigener DWG-Schreiber in Vorbereitung": "own DWG writer in preparation",
  "verdeckte Kanten sind im DXF noch nicht gerechnet": "hidden edges are not computed for DXF yet",
  "Textblatt mit Isometrie, nur als PDF": "text sheet with isometry, PDF only",
  "Ansichten und Isometrie": "Elevations and isometry",
  "DXF im Paket": "DXF in the package",
  "kein DXF": "no DXF",
  "noch kein PDF abgelegt": "no PDF filed yet",
  "In PDF & Ablage öffnen": "Open in PDF & filing",
  "In der Planliste bearbeiten": "Edit in the drawing list",
  "Modell zuletzt gespeichert": "Model last saved",
  "Die Ausgabe öffnet zuerst die Vorschau im BIM-Studio, dort wird die Datei erzeugt. Bauteilzeichnungen, gespeicherte Ausschnitte und abgelegte PDFs sind nicht im Paket.":
    "An output first opens the preview in the BIM studio, the file is created there. Component drawings, saved 2D views and filed PDFs are not in the package.",
  "Noch kein Gebäudemodell. Im Komplex-Designer einen Grundriss aufziehen, dann erscheinen die Pläne hier von selbst.":
    "No building model yet. Draw an outline in the Complex Designer and the plans appear here by themselves.",
  "Massing-Studio öffnen": "Open the massing studio",
  "Noch keine Bauteilzeichnungen in diesem Projekt.": "No component drawings in this project yet.",
  "Pläne werden geladen …": "Loading plans …",
  "Konnte nicht geladen werden": "Could not be loaded",
  "Erneut laden": "Load again",
  "Das Fenster wurde vom Browser blockiert.": "The browser blocked the window.",
  // BitAegis.jsx (?dokument=)
  "Dieses Dokument liegt nicht in diesem Projekt oder ist für Ihre Rolle nicht sichtbar.": "This document is not in this project or not visible for your role.",
  // BitAegis.jsx, project tiles: climate zone (CLIMATE_ZONE_LABELS of ../labels.js; "Polar" lives in objektfang-104.js) and work phase
  "Tropisch": "Tropical",
  "Subtropisch": "Subtropical",
  "Gemäßigt": "Temperate",
  "Kontinental": "Continental",
  "Mediterran": "Mediterranean",
  "Trocken (arid)": "Dry (arid)",
  "Klimazone 7": "Climate zone 7",
  "HOAI-Phase offen": "HOAI phase not set",
};
