import React, { createContext, useContext, useState, useCallback, useEffect } from "react";
import { TEILE_EN } from "./i18nTeile/index.js";

// Leichtgewichtiges i18n für die App-Shell (Sidebar/Topbar).
// Schlüssel sind die DEUTSCHEN Originaltexte: bei lang=de gibt t(key) den
// Schlüssel selbst zurück (DICT.de bleibt leer), bei lang=en den Eintrag
// aus DICT.en (Fallback: Schlüssel).

const I18nContext = createContext(null);

export const LANGS = { de: "Deutsch", en: "English" };

const DICT = {
  de: {},
  en: {
    // Sidebar-Sektionen
    "Übersicht": "Overview",
    "Planung": "Planning",
    "Ausschreibung & Kosten": "Tendering & Costs",
    "Ausführung": "Execution",
    "KI & Analyse": "AI & Analysis",
    "Stammdaten": "Master Data",
    "Modell & Prüfung": "Model & Checking",
    "Labor": "Lab",
    // NAV-PLAN 2026-10-13: sidebar groups in office workflow order (stations 0–10).
    // "Ausführungsplanung" and "Ausschreibung & Vergabe" already live in i18nTeile/
    // (honorar-angebote.js, projektakte-fokus.js).
    "Akquise & Auftrag": "Acquisition & contract",
    "Entwurf & Genehmigung": "Design & permit",
    "Bauüberwachung": "Site supervision",
    "Zeit & Schriftverkehr": "Time & correspondence",
    // Fehlergrenze je Route (70-07)
    "Dieses Modul konnte nicht geladen werden.": "This module could not be loaded.",
    "Dieses Modul ist ausgestiegen.": "This module has stopped.",
    "Vermutlich gibt es eine neue Version. Neu laden holt sie — Ihre Daten bleiben erhalten.": "There is probably a new version. Reloading fetches it — your data is kept.",
    "Der Rest der Anwendung läuft weiter. Ihre Daten sind nicht betroffen, solange Sie nicht neu laden, ohne zu sichern.": "The rest of the application keeps running. Your data is not affected unless you reload without saving.",
    "Neu laden": "Reload",
    "Zur Startseite": "Go to start page",
    "Fehlerbericht kopieren": "Copy error report",
    "Fehlerbericht kopiert": "Error report copied",
    "Fehlerbericht zum Kopieren": "Error report to copy",
    "Projekt sichern (.bitproj)": "Save project (.bitproj)",
    "Projekt gesichert": "Project saved",
    "Sichern fehlgeschlagen": "Saving failed",
    // Befundkarte (66-08)
    "Befundkarte": "Finding map",
    "Geschoss": "Storey",
    "PDF wird erstellt…": "Creating PDF…",
    "Befundkarte als PDF (A3)": "Finding map as PDF (A3)",
    "PDF fehlgeschlagen": "PDF failed",
    "Kollision": "Collision",
    "Duplikat": "Duplicate",
    "nicht größer als (Näherung)": "not larger than (approximation)",
    "gefüllt (Näherung)": "filled (approximation)",
    "deckungsgleich (Näherung)": "congruent (approximation)",
    "ohne Gegenstück": "without counterpart",
    "Abstand": "Clearance",
    "Nummer = laufende Nummer in der Befundliste.": "Number = running number in the finding list.",
    "Lage = Mitte der Überschneidung; bei „ohne Gegenstück“ Mitte des Bauteils, bei „Abstand“ Mitte der Lücke.": "Position = centre of the overlap; for “without counterpart” the centre of the element, for “clearance” the middle of the gap.",
    "Umriss aus Deckenplatten, auf 0,5 m gerastert.": "Outline from slabs, rasterised at 0.5 m.",
    "Umriss aus der Gebäudehülle (keine Deckenplatten), auf 0,5 m gerastert.": "Outline from the building envelope (no slabs), rasterised at 0.5 m.",
    "Für dieses Geschoss ließ sich kein Umriss ableiten.": "No outline could be derived for this storey.",
    "ohne Geschoss": "no storey",
    "Befunde auf diesem Geschoss": "findings on this storey",
    "Befunde ohne Lage sind nicht eingezeichnet.": "findings without position are not drawn.",
    "IDS-Befunde haben keine Lage und stehen nur in der Liste.": "IDS findings have no position and appear only in the list.",
    // Sidebar entries = page h1 (name table in src/navigation.js, 72-08)
    "Projektübersicht": "Project Overview",
    "Projekte": "Projects",
    "Berichte & Dokumente": "Reports & Documents",
    "Machbarkeit": "Feasibility",
    "Komplex-Designer": "Complex Designer",
    "Pläne": "Plans",
    // 88-06: menu title of the page "Werkplanung & Baustelle" (nav titles live here, navigation.test.js).
    // NAV-PLAN 2026-10-13: the page is split into "Werkplanung" (LP 5) and "Baustelle" (LP 8).
    "Werkplanung": "Detailed design",
    "Baustelle": "Site",
    "Bautagebuch führen": "Keep the site diary",
    "Prüf-Suite": "Check Suite",
    "BIM-Viewer & Tickets": "BIM Viewer & Tickets",
    "IFC-Viewer (LV-gekoppelt)": "IFC Viewer (BoQ-linked)",
    "Projektstände": "Project Snapshots",
    "AVA (Ausschreibung)": "AVA (Tendering)",
    "Finanzen & Nachträge": "Finance & Change Orders",
    "KI-Zentrale": "AI Hub",
    "Adressbuch": "Address Book",
    "Constraint-Zeichner": "Constraint Sketcher",
    // 72-05: the sketcher became a real sketch tool (menu title = h1, navigation.test.js reads this file).
    "Skizze": "Sketch",
    "Baustellen-Leitstand": "Site Control",
    "Investment": "Investment",
    "PDF & Ablage": "PDF & Filing",
    "Portfolio (Projektentwicklung)": "Portfolio (Property Development)",
    "KI Tool": "AI Tool",
    // Subtitles under h1s that now carry the menu name (post-merge review 27.09., SPRACHE-03)
    "Kollisionen, IDS & BCF: IFC-Modell geometrisch (Clash Detection) und semantisch (buildingSMART IDS) prüfen — Befunde als BCF 2.1 an die Fachplaner zurückgeben.":
      "Collisions, IDS & BCF: check the IFC model geometrically (clash detection) and semantically (buildingSMART IDS) — return findings to the specialist planners as BCF 2.1.",
    "Parametrisches Zeichnen nach FreeCAD-Vorbild — Constraints werden vom GCS-Solver (WASM) live gehalten. Ziehen verformt regelkonform.":
      "Parametric drawing modelled on FreeCAD — the GCS solver (WASM) keeps the constraints live. Dragging deforms within the rules.",
    // Links in the designer's integrations tab (IntegrationsPanel.jsx) — module
    // names from the N-02 name table.
    "BIM-Viewer — IFC importieren & ansehen": "BIM Viewer — import & view IFC",
    "Projektstände — IFC exportieren": "Project Snapshots — export IFC",
    // Project snapshots page (ModelVersions.jsx, 72-08); {name} slots are filled after t().
    // Terms (post-merge review 27.09., HUELLE-07): "Stand"/"snapshot" here = key
    // figures WITHOUT restore; the storage ring of 69-13 (SpeicherStatus) is
    // "Schnappschuss"/"restore point" WITH restore; the check suite shares a
    // "Prüflauf"/"check run". German never says "Schnappschuss" on this page.
    "Kennzahlen je festgehaltenem Stand – keine Wiederherstellung": "Key-figure snapshot per stage – no restore",
    "Stand festhalten": "Record snapshot",
    "Stand v{n} festgehalten": "Snapshot v{n} recorded",
    "Festhalten fehlgeschlagen": "Recording failed",
    "Lokaler Nutzer": "Local user",
    "Beschreibung, z. B. Entwurf nach Bauherren-Termin": "Description, e.g. design after client meeting",
    "Verlauf ({n})": "History ({n})",
    "Noch kein Stand festgehalten. Halten Sie den ersten Stand oben fest.": "No snapshot recorded yet. Record the first one above.",
    "{lv} LV-Pos. · {tickets} Tickets · Kostenanschlag {eur} €": "{lv} BoQ items · {tickets} tickets · cost estimate €{eur}",
    "Stände vergleichen": "Compare snapshots",
    "Mindestens zwei Stände nötig.": "At least two snapshots are needed.",
    "Kennzahl": "Key figure",
    "Datenaustausch": "Data exchange",
    "Projektdaten als JSON": "Project data as JSON",
    "IFC exportieren (schematisch)": "Export IFC (schematic)",
    "JSON lesen (Vorschau, ohne Übernahme)": "Read JSON (preview, not applied)",
    "Export als JSON oder schematisches IFC. Der JSON-Import liest eine Datei nur zur Vorschau – übernommen wird nichts.":
      "Export as JSON or schematic IFC. The JSON import only previews a file – nothing is applied.",
    "Projektdaten exportiert": "Project data exported",
    "IFC exportiert": "IFC exported",
    "Gelesen: {lv} LV-Pos., {tickets} Tickets, {kommentare} Kommentare – nicht übernommen (Vorschau)":
      "Read: {lv} BoQ items, {tickets} tickets, {kommentare} comments – not applied (preview)",
    "Datei konnte nicht gelesen werden": "The file could not be read",
    "Gebäude": "Buildings",
    "Offene Tickets": "Open tickets",
    "HOAI-Fortschritt": "HOAI progress",
    "LV-Positionen": "BoQ items",
    "Kostenanschlag (€)": "Cost estimate (€)",
    "Ausschreibungen": "Tenders",
    "Vergeben": "Awarded",
    "Vorgänge": "Tasks",
    "BGF (m²)": "GFA (m²)",
    // (The demo gate, feedback and tour texts of 72-08/72-12 went with the demo, 83-02.)
    "Bericht erzeugen": "Create a report",
    // Topbar / Shell
    "Aktuelles Projekt": "Current Project",
    "Projekt wählen…": "Select project…",
    "Keine Projekte": "No projects",
    // Shell states, header hints and footer (72-10 N-05); also the AI Hub load state
    "Bauprojekt-Plattform": "Construction project platform",
    "Beispiel": "Sample",
    "Portfolio – alle Projekte": "Portfolio – all projects",
    "Projekte werden geladen …": "Loading projects …",
    "Keine Verbindung zum Datenspeicher": "No connection to the data store",
    "Die Projektliste konnte nicht geladen werden.": "The project list could not be loaded.",
    "Meldung:": "Message:",
    "Hinweis: „npm run dev“ startet App und Server gemeinsam.": "Note: “npm run dev” starts the app and the server together.",
    "Erneut versuchen": "Try again",
    "Noch kein Projekt vorhanden": "No project yet",
    "Legen Sie Ihr erstes Projekt an – alle Module arbeiten auf dem gewählten Projekt.":
      "Create your first project – all modules work on the selected project.",
    "Neues Projekt anlegen": "Create new project",
    "Musterprojekt prüfen": "Check the sample project",
    "Einstellungen gespeichert": "Settings saved",
    "Speichern fehlgeschlagen": "Could not save",
    "Experimentelle Module — zeigen Visionen oder brauchen Zusatzdienste. Nicht Teil des Kernprodukts.":
      "Experimental modules — they show visions or need additional services. Not part of the core product.",
    "Kennzahlen werden geladen …": "Loading key figures …",
    "Die Kennzahlen konnten nicht geladen werden.": "The key figures could not be loaded.",
    "Nicht verfügbar – die Kennzahlen konnten nicht geladen werden.": "Not available – the key figures could not be loaded.",
    // A11y / Bedienelemente
    "Zum Inhalt springen": "Skip to content",
    "Hauptnavigation": "Main navigation",
    "Sidebar ausklappen": "Expand sidebar",
    "Sidebar einklappen": "Collapse sidebar",
    "Navigation umschalten": "Toggle navigation",
    "Zur Projektübersicht": "Go to project overview",
    "Sprache": "Language",
    "Einstellungen": "Settings",
    "KI-Assistent": "AI assistant",
    // Form dialog: close button and discard guard (72-11 N-07, FormModal/ui/dialog.jsx)
    "Dialog schließen": "Close dialog",
    "Ungespeicherte Eingaben verwerfen?": "Discard unsaved input?",
    "Weiter bearbeiten": "Keep editing",
    "Verwerfen": "Discard",
    // 115-05c: the draft bar of the designer (EntwurfLeiste) - moved here from the lazy accounting parts, which use them too
    "Speichern": "Save",
    "Gespeichert": "Saved",
    // Loading states and the toast region (72-12 N-09: App.jsx, LoadingState, ui/toaster.jsx)
    "Wird geladen …": "Loading …",
    "Wird geladen": "Loading",
    "Benachrichtigungen": "Notifications",
    "Meldung schließen": "Close notification",
    // Kostengruppen-Vorschlag über TypeSafe (Phase 76-03)
    "KG vorschlagen": "Suggest cost group",
    "Fehlende KG vorschlagen": "Suggest missing cost groups",
    "Kein eindeutiger Vorschlag": "No unambiguous suggestion",
    "kein Vorschlag": "no suggestion",
    "Vorschlag": "Suggestion",
    "Erst Kurztext oder Titel eingeben": "Enter a short text or title first",
    // Speicherstatus der Online-Demo (Phase 65-02)
    "gespeichert": "saved",
    "nicht gespeichert": "not saved",
    "bereit": "ready",
    "gerade eben": "just now",
    "vor": "",
    "Belegt": "Used",
    "von": "of",
    "Speicherstand nicht ermittelbar": "Storage usage unavailable",
    "Projekt als Datei sichern": "Save project to a file",
    "Projekt aus Datei laden": "Load project from a file",
    "Projekt sichern": "Save project",
    "Demo zurücksetzen": "Reset demo",
    "Demo zurücksetzen? Alle eigenen Eingaben gehen verloren.":
      "Reset the demo? Everything you entered will be lost.",
    "Der letzte Schreibvorgang ist fehlgeschlagen — die Arbeit ist nicht gesichert.":
      "The last write failed — your work is not saved.",
    "Projekt laden": "Load project",
    "Der aktuelle Stand in diesem Browser wird dabei vollständig ersetzt.":
      "This replaces everything currently stored in this browser.",
    "Projekt": "Project",
    "Gesichert am": "Saved on",
    "Datensätze": "Records",
    "Abbrechen": "Cancel",
    // Client-Build (70-01)
    "Alle Daten zurücksetzen": "Reset all data",
    "Alle Daten zurücksetzen? Alle Eingaben auf diesem Gerät gehen verloren.": "Reset all data? Everything you entered on this device will be lost.",
    "Die Daten liegen im Speicher dieses Browsers auf diesem Gerät — Sicherung als Datei empfohlen.": "The data lives in this browser's storage on this device — saving a backup file is recommended.",
    "Laden und ersetzen": "Load and replace",
    // Schnappschuss-Ring (69-13) — English "restore points", so it cannot be
    // confused with the key-figure "Project Snapshots" (no restore).
    "Schnappschüsse": "Restore points",
    "Vorher sichern (.bitproj)": "Save first (.bitproj)",
    "Alle Daten zurücksetzen?": "Reset all data?",
    "Alle Eingaben auf diesem Gerät gehen verloren.": "Everything entered on this device will be lost.",
    "Ein Schnappschuss der aktuellen Daten wird automatisch angelegt.": "A restore point of the current data is created automatically.",
    "Die letzten fünf Schnappschüsse — vor jedem Zurücksetzen, Import und Wiederherstellen automatisch angelegt.": "The last five restore points — created automatically before every reset, import and restore.",
    "Noch keine Schnappschüsse — sie entstehen automatisch vor dem nächsten Zurücksetzen oder Import.": "No restore points yet — they are created automatically before the next reset or import.",
    // Stored snapshot reasons (demoDb.js / schnappschuesse.js write them in German) and the
    // one plain-text error of the snapshot API that has no variable part.
    "vor Reset": "before reset",
    "vor Import": "before import",
    "vor Wiederherstellung": "before restore",
    "Speicher voll — der Schnappschuss konnte nicht angelegt werden. Bitte Daten als Datei exportieren oder ältere Schnappschüsse löschen.":
      "Storage full — the restore point could not be created. Please export the data as a file or delete older restore points.",
    "Wiederherstellen": "Restore",
    "Wiederherstellen?": "Restore?",
    "Schließen": "Close",
    // Sicherungs-Anstoß (69-07)
    "Ihre Arbeit liegt nur im Speicher dieses Browsers — als Datei sichern, damit sie einen geleerten Browser-Speicher übersteht.":
      "Your work lives only in this browser's storage — save it as a file so it survives cleared browser data.",
    "Später": "Later",
    // Issues (BCF) — Rückkanal-Karte (71-04)
    "Issues (BCF)": "Issues (BCF)",
    // Aktionspalette und Kürzel-Hilfe (69-12) — Querschnitts-Auflage Phase 49:
    // neue sichtbare Strings bekommen EN-Einträge.
    "Aktion": "Action",
    "Aktionen": "Actions",
    "Zur Prüf-Suite": "Go to the check suite",
    // "Musterprojekt prüfen" (also a palette action) is listed under Shell states above.
    "Kürzel und Aktionen": "Shortcuts and actions",
    "Diese Ansicht": "This view",
    "Keine Aktionen in dieser Ansicht": "No actions in this view",
    "Esc schließt": "Esc closes",
    "Pfeile zum Wählen · Enter zum Öffnen · Esc schließt · ? zeigt Kürzel":
      "Arrows to choose · Enter to open · Esc closes · ? shows shortcuts",
    // Verben der Prüf-Suite (69-12 Task 3)
    "Prüflauf starten": "Start check run",
    "Kollisionen und IDS am geladenen Modell prüfen": "Check collisions and IDS on the loaded model",
    "BCF exportieren": "Export BCF",
    "Befunde als BCF 2.1 an die Fachplaner zurückgeben": "Return findings to the specialist planners as BCF 2.1",
    "Bericht als PDF": "Report as PDF",
    "Prüfbericht mit Briefkopf als PDF exportieren": "Export the check report with letterhead as PDF",
    // Befund-Paket (69-14 Task 3)
    "Befund-Paket herunterladen": "Download findings package",
    "PDF + BCF + HTML-Zusammenfassung + Manifest als eine ZIP": "PDF + BCF + HTML summary + manifest as one ZIP",
    "Paket herunterladen": "Download package",
    "Befund-Paket": "Findings package",
    "Prüfbericht (PDF) + Befunde (BCF) + HTML-Zusammenfassung + Manifest (SHA-256) als eine ZIP-Datei — das Modell selbst bleibt aus Datenschutzgründen draußen.":
      "Check report (PDF) + findings (BCF) + HTML summary + manifest (SHA-256) as one ZIP file — the model itself stays out for data-protection reasons.",
    "„{{datei}}“ liegt in Ihrem Download-Ordner.": "“{{datei}}” is in your download folder.",
    "Befund-Paket „{{datei}}“ heruntergeladen": "Findings package “{{datei}}” downloaded",
    "(1 Hinweis im Manifest)": "(1 note in the manifest)",
    "({n} Hinweise im Manifest)": "({n} notes in the manifest)",
    "Befund-Paket fehlgeschlagen: ": "Findings package failed: ",
    // IDS-Editor (69-08). The validation texts come from idsEditorKern.js
    // (pruefeEingabe) and reach t() through a variable — idsEditorKern.test.js
    // checks that each of them has an entry here.
    "Eigene IDS-Regeln": "Own IDS rules",
    "Anzahl": "Count",
    ".ids laden": "Load .ids",
    "Als .ids herunterladen": "Download as .ids",
    "Erneut prüfen": "Check again",
    "Schreiben Sie eine Prüfregel in vier Schritten: Klasse, Property-Set und Eigenschaft, Anforderung, Name. Die Vorschläge stammen aus dem geladenen Modell; eigene Eingaben gehen immer.":
      "Write a check rule in four steps: class, property set and property, requirement, name. The suggestions come from the loaded model; your own entries always work.",
    "„Erneut prüfen“ ist möglich, sobald ein Modell geladen ist und kein Prüflauf läuft.":
      "“Check again” is available once a model is loaded and no check run is in progress.",
    "Für dieses Modell liegen keine Property-Sets vor — eigene Regeln werden erst an einem Modell mit Semantik ausgewertet.":
      "This model has no property sets — own rules are only evaluated on a model with semantics.",
    "Neue Regel": "New rule",
    "Klasse (IFC-Typ)": "Class (IFC type)",
    "Property-Set": "Property set",
    "Eigenschaft": "Property",
    "Die Eigenschaft muss …": "The property must …",
    "vorhanden sein": "exist",
    "einen bestimmten Wert haben": "have a specific value",
    "einen Wert aus einer Liste haben": "have a value from a list",
    "Erwarteter Wert": "Expected value",
    "Erlaubte Werte (durch Semikolon getrennt)": "Allowed values (separated by semicolons)",
    "Kardinalität": "Cardinality",
    "required — gilt für jedes Bauteil der Klasse": "required — applies to every element of the class",
    "optional — nur prüfen, wo die Eigenschaft vorhanden ist": "optional — check only where the property exists",
    "prohibited — darf nicht vorkommen": "prohibited — must not occur",
    "Ohne Eigenschaft gilt die Wahl für die Klasse: required = muss im Modell vorkommen, prohibited = darf nicht vorkommen.":
      "Without a property the choice applies to the class: required = must occur in the model, prohibited = must not occur.",
    "Name der Regel (optional)": "Rule name (optional)",
    "wird aus den Angaben gebildet": "built from your entries",
    "Regel hinzufügen": "Add rule",
    "eigene Regel": "own rule",
    "Regel „{{name}}“ löschen": "Delete rule “{{name}}”",
    "Noch keine eigenen Regeln. Die erste entsteht oben in vier Schritten.": "No own rules yet. The first one takes four steps above.",
    "darf im Modell nicht vorkommen": "must not occur in the model",
    "muss im Modell vorkommen": "must occur in the model",
    "muss vorhanden sein": "must exist",
    "darf nicht vorhanden sein": "must not exist",
    "eines von": "one of",
    "Muster": "pattern",
    "Einschränkung": "restriction",
    "+{{anzahl}} weitere Anforderungen": "+{{anzahl}} more requirements",
    "Regel „{{name}}“ hinzugefügt — „Erneut prüfen“ wertet sie aus.": "Rule “{{name}}” added — “Check again” evaluates it.",
    "Regel „{{name}}“ gelöscht": "Rule “{{name}}” deleted",
    "Rückgängig": "Undo",
    "Eigene Regeln konnten nicht gespeichert werden: ": "Own rules could not be saved: ",
    "Es gibt noch keine eigenen Regeln zum Herunterladen.": "There are no own rules to download yet.",
    "Eigene Prüfregeln": "Own check rules",
    "1 eigene Regel als .ids heruntergeladen": "1 own rule downloaded as .ids",
    "{{anzahl}} eigene Regeln als .ids heruntergeladen": "{{anzahl}} own rules downloaded as .ids",
    "Ohne partOf-Facetten geschrieben (die Prüf-Suite wertet sie nicht aus): ": "Written without partOf facets (the Check Suite does not evaluate them): ",
    "Download fehlgeschlagen: ": "Download failed: ",
    "Die Datei enthält keine Spezifikationen.": "The file contains no specifications.",
    "1 Regel geladen — „Erneut prüfen“ wertet sie aus.": "1 rule loaded — “Check again” evaluates it.",
    "{{anzahl}} Regeln geladen — „Erneut prüfen“ wertet sie aus.": "{{anzahl}} rules loaded — “Check again” evaluates them.",
    "(1 vorhandene Regel gleichen Namens ersetzt)": "(1 existing rule with the same name replaced)",
    "({{anzahl}} vorhandene Regeln gleichen Namens ersetzt)": "({{anzahl}} existing rules with the same name replaced)",
    "Doppelte Namen in der Datei umbenannt: ": "Duplicate names in the file renamed: ",
    "„Rückgängig“ ist nicht mehr möglich — das Projekt wurde gewechselt.": "“Undo” is no longer possible — the project was switched.",
    "„Rückgängig“ ist nicht möglich — es gibt wieder eine Regel mit diesem Namen.": "“Undo” is not possible — a rule with this name exists again.",
    // Lead text of the idsWriter name warning (idsEditorKern.WRITER_WARNUNGEN) —
    // it reaches t() through a variable; idsEditorKern.test.js checks it.
    "Name enthält auffällige Zeichen und wurde nur escapet geschrieben: ": "Name contains unusual characters and was only written escaped: ",
    "IDS-Datei nicht lesbar: ": "IDS file not readable: ",
    "Bitte wählen Sie eine IFC-Klasse, z. B. IfcWall.": "Please choose an IFC class, e.g. IfcWall.",
    "Die Klasse muss ein IFC-Typ sein, z. B. IfcWall.": "The class must be an IFC type, e.g. IfcWall.",
    "Zum Property-Set gehört eine Eigenschaft.": "A property set needs a property.",
    "Zur Eigenschaft gehört ein Property-Set.": "A property needs a property set.",
    "Ein Wert braucht ein Property-Set und eine Eigenschaft.": "A value needs a property set and a property.",
    "Bitte geben Sie den erwarteten Wert an.": "Please enter the expected value.",
    "Eine Aufzählung braucht mindestens zwei Werte, getrennt durch Semikolon.": "A list needs at least two values, separated by semicolons.",
    "„optional“ prüft nur einen Wert, wo die Eigenschaft vorhanden ist — bitte wählen Sie einen Wert oder eine Liste, oder „required“ bzw. „prohibited“.":
      "“optional” only checks a value where the property exists — please choose a value or a list, or “required” or “prohibited”.",
    "Eine Regel mit diesem Namen gibt es schon — bitte vergeben Sie einen anderen Namen.": "A rule with this name already exists — please choose a different name.",
    // Prüflauf teilen (69-06; was "Stand teilen" — see the term note at ModelVersions above)
    "Prüflauf teilen": "Share check run",
    "Link auf Quelle, Regelsatz, Filter und den gewählten Befund kopieren": "Copy a link to source, rule set, filters and the selected finding",
    "Link zum Prüflauf kopiert": "Link to the check run copied",
    "Link zum Prüflauf (Strg+C zum Kopieren):": "Link to the check run (Ctrl+C to copy):",
    "Prüflauf konnte nicht geteilt werden — unbekannte Modellquelle.": "Could not share the check run — unknown model source.",
    "Dieser Link zeigt einen Prüflauf mit einem eigenen Modell — das Modell selbst reist aus Datenschutzgründen nicht mit. Bitte die Datei erneut wählen; Quelle, Regelsatz, Filter und der gewählte Befund werden dann wiederhergestellt.":
      "This link points to a check run with your own model — the model itself does not travel for data-protection reasons. Please pick the file again; source, rule set, filters and the selected finding are then restored.",
    "BCF importieren": "Import BCF",
    "Antwort-BCF exportieren": "Export response BCF",
    "Issues importiert": "Issues imported",
    "BCF-Import fehlgeschlagen": "BCF import failed",
    "BCF-Export fehlgeschlagen": "BCF export failed",
    "Antwort-BCF exportiert": "Response BCF exported",
    "Keine Antworten — es gibt nichts zu exportieren.": "No responses — nothing to export.",
    "gespeicherte Antwort gelöscht — Topic fehlt im neuen Import": "stored response dropped — topic missing from the new import",
    "BCF des Generalplaners importieren (Solibri/Catenda) — Themen beantworten und als BCF zurückgeben.":
      "Import the general planner's BCF (Solibri/Catenda) — answer topics and return them as BCF.",
    "Noch keine Issues importiert.": "No issues imported yet.",
    "(ohne Titel)": "(untitled)",
    "Antwort…": "Response…",
    "Antwort speichern": "Save response",
    "Antwort löschen": "Delete response",
    "Antwort gespeichert": "Response saved",
    "Antwort gelöscht": "Response deleted",
    "Antwort unverändert.": "Response unchanged.",
    "Antwort braucht einen Text — zum Entfernen „Antwort löschen\" nutzen.": "A response needs text — use \"Delete response\" to remove it.",
    "Snapshot des Issues": "Issue snapshot",
    "Topics": "Topics",
    "Antworten": "Responses",
    "Titel": "Title",
    "Status": "Status",
    "Autor": "Author",
    "Datum": "Date",
    "Bauteile": "Components",
    "Kommentare": "Comments",
    // "Weiter mit" bar and its steps (72-09 N-03: WeiterMit.jsx, src/naechsteSchritte.js — texts pass through t())
    "Weiter mit": "Continue with",
    "Labor-Modul – zeigt eine Vision oder braucht einen Zusatzdienst, nicht Teil des Kernprodukts":
      "Lab module – shows a vision or needs an additional service, not part of the core product",
    "Zurück zur Projektübersicht": "Back to the project overview",
    "Projekt im Entwurf öffnen": "Open the project in the design",
    "Prüfbericht in der Prüf-Suite": "Check report in the Check Suite",
    "Kostenkontrolle": "Cost control",
    "Brandschutz-Nachweis": "Fire safety verification",
    "Modell prüfen": "Check the model",
    "Kosten in der AVA": "Costs in AVA",
    "Tickets im BIM-Viewer verfolgen": "Follow tickets in the BIM Viewer",
    "Mengen in die AVA": "Quantities to AVA",
    "Nachträge entscheiden": "Decide change orders",
    "Mengen im LV prüfen": "Check quantities in the BoQ",
    "Tickets": "Tickets",
    "Im Modell prüfen": "Check in the model",
    "Abrechnung prüfen": "Check the settlement",
    "Bieter ausschreiben": "Invite bidders",
    "Nachträge": "Change orders",
    "Zurück zum Gebäudemodell": "Back to the building model",
    // Command palette (65-05/69-12, Befehlspalette.jsx and the header button in Layout.jsx)
    "Modul": "Module",
    "Kontakt": "Contact",
    "Suche und Befehle": "Search and commands",
    "Modul, Projekt, Kontakt oder Aktion…": "Module, project, contact or action…",
    "Nichts gefunden": "Nothing found",
    // Project overview (72-09 N-04: Dashboard.jsx, AktivesProjekt.jsx; module labels come from tables)
    "Entwurf": "Design",
    "Prüfen": "Check",
    "Ausschreiben": "Tender",
    "AVA": "AVA",
    "Bericht": "Report",
    "Aktives Projekt: {name}": "Active project: {name}",
    "Die Projektdaten konnten nicht geladen werden: {fehler}": "The project data could not be loaded: {fehler}",
    "1 offenes Ticket": "1 open ticket",
    "{n} offene Tickets": "{n} open tickets",
    "1 offener Nachtrag": "1 open change order",
    "{n} offene Nachträge": "{n} open change orders",
    "Weiter im Projekt": "Continue in the project",
    "Offene Punkte": "Open items",
    "Keine offenen Tickets": "No open tickets",
    "Keine offenen Nachträge": "No open change orders",
    "Planungsfortschritt": "Planning progress",
    "Planungsfortschritt {name}": "Planning progress {name}",
    "Fertig": "Done",
    "{modul} für {name}": "{modul} for {name}",
    "Neues Projekt": "New project",
    "Projekte gesamt": "Projects in total",
    "Im Bau": "Under construction",
    "In Planung": "In planning",
    "m² gesamt": "m² in total",
    "Fällig <6 Mon.": "Due <6 mo.",
    "Alle verwalten": "Manage all",
    "Die Projekte konnten nicht geladen werden: {fehler}": "The projects could not be loaded: {fehler}",
    "Noch keine Projekte": "No projects yet",
    "Legen Sie das erste Projekt an, um es hier in der Übersicht zu sehen.":
      "Create the first project to see it here in the overview.",
    "Portfolio-Status": "Portfolio status",
    "Keine Daten.": "No data.",
    "Schnellzugriff": "Quick access",
    // 404 and ways back into the app (72-16 N-18: PageNotFound.jsx, seitenLink.js rechtsRueckweg, Anmeldung.jsx)
    "Seite nicht gefunden": "Page not found",
    "Die Seite „{name}“ gibt es in dieser Anwendung nicht.": "There is no page “{name}” in this application.",
    "Zur Übersicht": "Go to the overview",
    "Zur App": "Go to the app",
    "Zurück zur App": "Back to the app",
    "Zurück zur Anmeldung": "Back to sign-in",
    // Tickets (72-13 N-10/N-12: BimViewer.jsx, IssueForm.jsx, IssuePanel.jsx, BcfIssues.jsx, BimTaskPanel.jsx)
    "Projektdaten konnten nicht geladen werden": "Project data could not be loaded",
    "Ticket nicht gefunden": "Ticket not found",
    "Ticket konnte nicht gespeichert werden": "The ticket could not be saved",
    "Ticket gespeichert": "Ticket saved",
    "Ticket konnte nicht gelöscht werden": "The ticket could not be deleted",
    "Ticket gelöscht": "Ticket deleted",
    "IFC-Modell mit BCF-Ticketverwaltung & Kollaboration — betroffene Stellen direkt im 3D-Modell":
      "IFC model with BCF ticket management & collaboration — affected spots directly in the 3D model",
    "Im IFC-Viewer ansehen": "View in the IFC Viewer",
    "Klick ins Modell…": "Click into the model…",
    "Kommentar setzen": "Place a comment",
    "Ticket ohne Modellpunkt": "Ticket without a model point",
    "Platzierung abbrechen": "Cancel placement",
    "Ticket im Modell setzen": "Place a ticket in the model",
    "Ticket und Kommentar im Modell brauchen ein Gebäude – „Ticket ohne Modellpunkt“ geht auch ohne.":
      "Tickets and comments in the model need a building – “Ticket without a model point” works without one.",
    "Gebäude wählen…": "Select building…",
    "Noch kein Gebäude": "No building yet",
    "klicken Sie, um ein Ticket zu setzen": "click to place a ticket",
    "klicken Sie, um einen Kommentar zu setzen": "click to place a comment",
    "Modell wird geladen…": "Loading model…",
    "Noch kein Gebäude für dieses Projekt": "No building for this project yet",
    "Setzen Sie einen Baukörper im Komplex-Designer oder sehen Sie sich ein IFC-Modell im IFC-Viewer an. Tickets ohne Modellpunkt lassen sich schon jetzt anlegen.":
      "Place a building mass in the Complex Designer or view an IFC model in the IFC Viewer. Tickets without a model point can be created right away.",
    "Baukörper im Komplex-Designer setzen": "Place a building mass in the Complex Designer",
    "IFC im IFC-Viewer ansehen": "View IFC in the IFC Viewer",
    "Kein Projekt gewählt": "No project selected",
    "Wählen Sie oben ein Projekt – dann erscheint hier sein Gebäudemodell.":
      "Select a project at the top – its building model then appears here.",
    "Ticket im Modell setzen braucht ein Gebäude": "Placing a ticket in the model needs a building",
    "Kommentar setzen braucht ein Gebäude": "Placing a comment needs a building",
    "Ticket bearbeiten": "Edit ticket",
    "Neues Ticket": "New ticket",
    "Position im Modell": "Position in the model",
    "Ohne Modellpunkt — das Ticket erscheint in der Liste, nicht als Marke im 3D-Modell.":
      "Without a model point — the ticket appears in the list, not as a marker in the 3D model.",
    "z. B. Kollision Lüftungskanal / Unterzug": "e.g. collision ventilation duct / downstand beam",
    "Beschreibung": "Description",
    "Priorität": "Priority",
    "Zuständig": "Assigned to",
    "Name / Gewerk": "Name / trade",
    "IFC-Bauteil (GlobalId)": "IFC element (GlobalId)",
    "z. B. 2O2Fr$t4X7Zf8NOew3FLOH": "e.g. 2O2Fr$t4X7Zf8NOew3FLOH",
    "Speichern…": "Saving…",
    "Ticket speichern": "Save ticket",
    "Tickets werden geladen…": "Loading tickets…",
    "Noch keine Tickets. Legen Sie eines ohne Modellpunkt an oder setzen Sie es im Modell.":
      "No tickets yet. Create one without a model point or place it in the model.",
    "Noch keine Tickets. Legen Sie eines ohne Modellpunkt an.": "No tickets yet. Create one without a model point.",
    "Ticket „{titel}“ bearbeiten": "Edit ticket “{titel}”",
    "Ticket „{titel}“ löschen": "Delete ticket “{titel}”",
    "Löschen bestätigen": "Confirm deletion",
    "Bauteil im IFC-Viewer zeigen": "Show element in the IFC Viewer",
    "Bauteil {guid} im IFC-Viewer zeigen": "Show element {guid} in the IFC Viewer",
    "Nachtrag anlegen zu Ticket „{titel}“": "Create a change order for ticket “{titel}”",
    "Tickets konnten nicht geladen werden": "Tickets could not be loaded",
    "Ticket öffnen": "Open ticket",
    "Ticket angelegt": "Ticket created",
    "Zu diesem Befund gibt es schon ein Ticket.": "There already is a ticket for this finding.",
    "Ticket konnte nicht angelegt werden": "The ticket could not be created",
    "gespeicherte Antwort gelöscht — Befund fehlt im neuen Import":
      "stored response dropped — finding missing from the new import",
    "Befunde importiert": "Findings imported",
    "Beispiel-BCF konnte nicht geladen werden": "The sample BCF could not be loaded",
    "Befunde": "Findings",
    "Befunde (BCF)": "Findings (BCF)",
    "BCF des Generalplaners importieren (Solibri/Catenda) — Befunde beantworten, als Ticket übernehmen und als BCF zurückgeben.":
      "Import the general planner's BCF (Solibri/Catenda) — answer findings, take them over as tickets and return them as BCF.",
    "Ticket": "Ticket",
    "Als Ticket anlegen": "Create as ticket",
    "Für ein Ticket zuerst ein Projekt wählen.": "Select a project first to create a ticket.",
    "Snapshot des Befunds": "Finding snapshot",
    "Noch keine Befunde importiert.": "No findings imported yet.",
    "Lade Beispiel-BCF…": "Loading sample BCF…",
    "Beispiel-BCF laden": "Load sample BCF",
    "BIM-Tickets → Roboterauftrag": "BIM tickets → robot task",
    "Keine offenen BIM-Tickets.": "No open BIM tickets.",
    "zugewiesen": "assigned",
    "Roboter beauftragen": "Assign a robot",
    "Kein freier Roboter — Einheit stoppen/freigeben, um zu beauftragen.":
      "No free robot — stop/release a unit to assign it.",
    // IFC Viewer (72-13 N-11: IfcViewer.jsx)
    "Lade Musterprojekt…": "Loading sample project…",
    "Das Musterprojekt konnte nicht geladen werden": "The sample project could not be loaded",
    "Erwartet unter public/beispiel/musterprojekt.ifc.": "Expected at public/beispiel/musterprojekt.ifc.",
    "Bauteil {sel} ist im geladenen Modell nicht enthalten.": "Element {sel} is not part of the loaded model.",
    "IFC-Modell ansehen, Bauteile markieren und Mengen an LV-Positionen übergeben":
      "View the IFC model, mark elements and pass quantities to BoQ items",
    "Datei…": "File…",
    "Anderes IFC wählen": "Choose another IFC",
    "Eigenes IFC wählen": "Choose your own IFC",
    "Musterprojekt laden": "Load sample project",
    "Dreiecke": "Triangles",
    "Arbeite…": "Working…",
    "Noch kein Modell — eigenes IFC wählen oder Musterprojekt laden":
      "No model yet — choose your own IFC or load the sample project",
    "Bauteil {sel} wird markiert, sobald ein Modell geladen ist": "Element {sel} will be marked once a model is loaded",
    "Auswahl aufheben": "Clear selection",
    "per GUID gewählt": "selected by GUID",
    "Ticket zu diesem Bauteil": "Ticket for this element",
    // Change orders (72-14 N-13/N-14: Finance.jsx, ChangeOrderForm.jsx, ChangeOrderTable.jsx, FinanceSummary.jsx)
    "Das Ticket gehört zu einem anderen Projekt. Wählen Sie dieses Projekt oben in der Kopfzeile.":
      "The ticket belongs to another project. Select that project in the header.",
    "Ticket konnte nicht geladen werden": "The ticket could not be loaded",
    "Zur Abrechnung": "Go to the settlement",
    "Dieser Statuswechsel ist nicht erlaubt.": "This status change is not allowed.",
    "Nachtrag genehmigt": "Change order approved",
    "Nachtrag abgelehnt": "Change order rejected",
    "Status geändert": "Status changed",
    "Nachtrag konnte nicht gespeichert werden": "The change order could not be saved",
    "Nachtrag gespeichert": "Change order saved",
    "Nachtrag angelegt": "Change order created",
    "Nachträge aller Projekte": "Change orders of all projects",
    "Nachträge für {name}": "Change orders for {name}",
    "Kostenkontrolle (AVA)": "Cost control (AVA)",
    "Alle Projekte": "All projects",
    "Baustellen-Leitstand (Labor)": "Site Control (Lab)",
    "Nachträge konnten nicht geladen werden": "Change orders could not be loaded",
    "Nachtrag bearbeiten": "Edit change order",
    "Neuer Nachtrag": "New change order",
    "Bezug:": "Reference:",
    "Ticket „{titel}“": "Ticket “{titel}”",
    "z. B. Zusätzliche Tiefgaragenstellplätze": "e.g. additional underground parking spaces",
    // Tiefgaragen-Planer (B-87-11): 0 means "not set" because NumberField emits 0 for an emptied field.
    "Garagenlänge (0 = ganzer Footprint)": "Garage length (0 = whole footprint)",
    "Barrierefrei (0 = Quote)": "Accessible spaces (0 = quota)",
    "Kein aktives Projekt – bitte wählen Sie oben in der Kopfzeile ein Projekt.":
      "No active project – please select a project in the header.",
    "Der Nachtrag wird dem aktiven Projekt zugeordnet. Ein anderes Projekt wählen Sie oben in der Kopfzeile.":
      "The change order is assigned to the active project. Select another project in the header.",
    "Kostenwirkung (€)": "Cost impact (€)",
    "leer = noch nicht beziffert, negativ = Einsparung": "empty = not quantified yet, negative = saving",
    "Über Genehmigen oder Ablehnen entscheiden Sie in der Liste.": "You approve or reject in the list.",
    "Einreichungsdatum": "Submission date",
    "Nachtrag speichern": "Save change order",
    "Nachtragshistorie": "Change order history",
    "Noch keine Nachträge": "No change orders yet",
    "Noch keine Nachträge für dieses Projekt": "No change orders for this project yet",
    "Ersten Nachtrag erfassen": "Record the first change order",
    "Kostenwirkung": "Cost impact",
    "Genehmigen": "Approve",
    "Ablehnen": "Reject",
    "Bearbeiten": "Edit",
    "Kostenwirkung gesamt": "Total cost impact",
    "Genehmigte Kostenwirkung": "Approved cost impact",
    "Nachträge gesamt": "Change orders in total",
    "Zur Genehmigung offen": "Awaiting approval",
    // AVA: bill of quantities and settlement (72-15 N-15/N-16: LVTable.jsx, SettlementPanel.jsx, AVA.jsx)
    "Position anlegen": "Create item",
    "Noch keine Positionen. Legen Sie die erste Position an oder übernehmen Sie Mengen aus dem BIM-Modell.":
      "No items yet. Create the first item or take over quantities from the BIM model.",
    "Erste Position anlegen": "Create the first item",
    "Mengen aus dem BIM-Modell": "Quantities from the BIM model",
    "Position in diesem Gewerk anlegen": "Create an item in this trade",
    "Position im Gewerk {gewerk} anlegen": "Create an item in trade {gewerk}",
    "Löschen von Position {oz} bestätigen": "Confirm deleting item {oz}",
    "Wirklich löschen?": "Really delete?",
    "Ja": "Yes",
    "Position {oz} Details": "Item {oz} details",
    "Position {oz} bearbeiten": "Edit item {oz}",
    "Position {oz} löschen": "Delete item {oz}",
    "Nachträge (genehmigt)": "Change orders (approved)",
    "Neue Auftragssumme": "New contract sum",
    "{n} offen – in Finanzen entscheiden": "{n} open – decide in Finance",
    "Keine offenen oder genehmigten Nachträge.": "No open or approved change orders.",
    "Nachtrag anlegen": "Create change order",
    "Noch keine vergebenen Aufträge. Erteilen Sie zuerst im Preisspiegel einen Zuschlag.":
      "No awarded contracts yet. Award a contract in the price comparison first.",
    "Zum Preisspiegel": "Go to the price comparison",
    "Ausschreibung · Vergabe · Abrechnung": "Tendering · Award · Settlement",
    "Projekt-Bundle importieren …": "Import project bundle …",
    // Report (72-15 N-15: ReportDocument.jsx, Reports.jsx)
    "Klimazone": "Climate zone",
    "Δ Vergabe ggü. Anschlag der vergebenen Positionen": "Δ award vs. estimate of the awarded items",
    "Nachträge genehmigt ({n})": "Change orders approved ({n})",
    "Nachträge offen ({n})": "Change orders open ({n})",
    "Auftragssumme inkl. Nachträge": "Contract sum incl. change orders",
    "Auftragssumme = Vergabesumme + genehmigte Nachträge; offene Nachträge sind nicht enthalten.":
      "Contract sum = award sum + approved change orders; open change orders are not included.",
    "{prozent} % ggü. Anschlag der vergebenen Positionen": "{prozent} % vs. estimate of the awarded items",
    "Genehmigte Nachträge ({n}): {summe}.": "Approved change orders ({n}): {summe}.",
    "Die Auftragssumme inkl. Nachträge beträgt {summe}.": "The contract sum incl. change orders is {summe}.",
    "Noch nicht entschiedene Nachträge ({n}): {summe}.": "Change orders not decided yet ({n}): {summe}.",
    "Pläne lassen sich erst mit einem Gebäude anhängen – für dieses Projekt ist noch keins angelegt.":
      "Plans can only be attached once there is a building – none has been created for this project yet.",
    "Plan als PDF ist erst mit einem Gebäude möglich – für dieses Projekt ist noch keins angelegt.":
      "A plan as PDF needs a building – none has been created for this project yet.",
    "Setzen Sie einen Baukörper im Komplex-Designer oder laden Sie ein IFC-Modell – dann entstehen hier Grundriss, Ansicht und Schnitt.":
      "Place a building mass in the Complex Designer or load an IFC model – floor plan, elevation and section then appear here.",
    "IFC laden": "Load IFC",
    // Feasibility sample and designer integrations (72-16 N-17/N-18: RealEstateFeasibility.jsx, IntegrationsPanel.jsx)
    "Beispielrechnung mit Richtwerten – nicht Ihr Projekt": "Sample calculation with guide values – not your project",
    "Die Werte sind fest hinterlegte Richtwerte eines Beispiels und stammen nicht aus dem aktuellen Projekt. Änderungen in den Reitern werden nicht gespeichert.":
      "The values are fixed guide values of an example and do not come from the current project. Changes in the tabs are not saved.",
    "Eigenes Grundstück im Komplex-Designer erfassen": "Record your own plot in the Complex Designer",
    "KI-Optimierungsvorschläge": "AI optimisation suggestions",
    "Alle anzeigen": "Show all",
    "IFC-Export im Komplex-Designer (Gebäudemodell)": "IFC export in the Complex Designer (building model)",
    "Zusätzlich exportiert der Reiter {reiter} das aktuelle Modell direkt als IFC-Datei.":
      "In addition, the {reiter} tab exports the current model directly as an IFC file.",
    "Gebäudemodell": "Building model",
    // Unit focus 1:50 (Hermes 75-09: WohnungsFokus.jsx)
    "Kein freier Platz für dieses Möbel in diesem Raum.": "No free space for this piece of furniture in this room.",
    "Auto": "Auto",
    "Auto-Möblierung": "Auto-furnishing",
    "Auto-Möbel entfernen": "Remove auto furniture",
    "Bewegungsflächen-Stufe": "Clearance level",
    "Standard": "Standard",
    "Kollision sperrt": "Collision blocks",
    "Möbel gelten sofort im Innenausbau, dauerhaft erst mit „Entwurf speichern“.":
      "Furniture applies to the interior fit-out at once, permanently only with “Save design”.",
    "Dafür braucht der Entwurf Name und Standort.": "For that the design needs a name and a location.",
    "Maßstab": "Scale",
    "Anschlag": "Hinge side",
    "rechts": "right",
    "links": "left",
    "R dreht · Entf löscht · Pfeile verschieben (5 cm)": "R rotates · Del deletes · arrows move (5 cm)",
    "Wohnmöbel": "Home furniture",
    "Wohnfläche (WoFlV)": "Living area (WoFlV)",
    "Brutto-Raumfläche": "Gross room area",
    "Bewegungsflächen-Nachweis": "Clearance verification",
    "Konflikte": "Conflicts",
    "Stufe": "Level",
    "Standard (Blatt 07)": "Standard (sheet 07)",
    "Proportion je Raum": "Proportion per room",
    "Bürostandard": "Office standard",
    "Belichtung 1/8": "Daylight 1/8",
    "passiert": "passed",
    "warnend": "warning",
    "Iso der WE": "Isometric of the unit",
    "Iso nicht verfügbar — Grundriss-Modell unvollständig.": "Isometric not available — floor plan model incomplete.",
    // --- Buchhaltung 79-01 (Menü, Weiter mit) ---
    "Büro": "Office",
    "Buchhaltung": "Accounting",
    "Leistungsstand je LP pflegen": "Update progress per work stage",
    // --- Personal & Einstellungen 80-01 (Fundament) ---
    // The only i18n.jsx change of phase 80 (D-P80-10). Menu texts must live here
    // (navigation.test.js reads i18n.jsx only); everything else of the phase goes into
    // i18nTeile/einstellungen.js (lane A) and i18nTeile/personal-*.js (lane B).
    // [ASSUMED] "Personnel" serves the menu entry and the expense category "personal"
    // of 79 alike (the key moved here from buchhaltung-ausgaben.js, where it read "Payroll").
    "Personal": "Personnel",
    // Words both lanes need, entered once ahead of them
    "Ändern": "Change",
    "Bestätigen": "Confirm",
    "Verlauf": "History",
    "gültig ab": "valid from",
    "Einstellung": "Setting",
    // Settings areas (src/lib/settings/bereiche.js)
    "Büro & Briefkopf": "Office & letterhead",
    "Büroname, Adresse und Kontakt im Kopf aller Berichte": "Office name, address and contact in the header of every report",
    "Darstellung & Sprache": "Appearance & language",
    "Hell, dunkel oder wie das System; Deutsch oder Englisch": "Light, dark or like the system; German or English",
    "Daten & Sicherung": "Data & backup",
    "Projektdatei sichern und laden, Schnappschüsse und Zurücksetzen": "Save and load the project file, snapshots and reset",
    "Datenschutz & Browserdaten": "Privacy & browser data",
    "Was dieser Browser speichert und welche Einwilligungen gelten": "What this browser stores and which consents apply",
    "KI-Verbindungen": "AI connections",
    "Sprachmodelle und Zugänge der KI-Zentrale": "Language models and access of the AI centre",
    "Kataloge & Bürostandards": "Catalogues & office standards",
    "Mengenregeln und Kataloge der Ausschreibung": "Quantity rules and catalogues of the tendering",
    "Regelwerke": "Rule books",
    "Gesetzliche Werte und Bürowerte mit Quelle und gültig ab": "Statutory and office values with source and valid-from date",
    "Personal-Vorlagen": "Personnel templates",
    "Checklisten für Einstellung und Austritt": "Checklists for hiring and leaving",
    "System & Info": "System & info",
    "Build, Datenquelle, Rolle und Speicherzustand — nur lesen": "Build, data source, role and storage state — read only",
    // Personnel tabs (src/lib/people/reiter.js)
    "Mitarbeitende": "Staff",
    "Stammdaten, Funktion, Kammer, Qualifikationen und Projekte": "Master data, position, chamber, qualifications and projects",
    "Mitarbeitersuche": "Recruiting",
    "Stellen, Bewerbungen und Löschfristen": "Vacancies, applications and deletion deadlines",
    "Einstellung & Austritt": "Onboarding & offboarding",
    "Checklisten für Eintritt und Austritt": "Checklists for joining and leaving",
    "Verträge": "Contracts",
    "Arbeitsverträge, Gehaltsverlauf und Fristen": "Employment contracts, salary history and deadlines",
    // Rule books (src/lib/settings/regelwerke.js, src/lib/people/hrRegeln.js)
    "Buchhaltung & Steuern": "Accounting & taxes",
    "Personal & Arbeitsrecht": "Personnel & labour law",
    "SKR03": "SKR03",
    "SKR04": "SKR04",
    "Pflege im Reiter Ausgangsrechnungen › Mahnwesen": "Maintained in the tab Outgoing invoices › Dunning",
    "Mindestlohn & Beschäftigungsarten": "Minimum wage & kinds of employment",
    "Probezeit & Kündigung": "Probation & notice",
    "Befristung": "Fixed-term contracts",
    "Urlaub": "Leave",
    "Arbeitszeit & Bürostandards": "Working time & office standards",
    "Aufbewahrung & Löschung": "Retention & deletion",
    "Erinnerungen": "Reminders",
    "Gesetzlicher Mindestlohn": "Statutory minimum wage",
    "Minijob-Verdienstgrenze": "Mini-job earnings limit",
    "Obergrenze des Übergangsbereichs (Midijob)": "Upper limit of the transition zone (midi-job)",
    "Werkstudierende: Wochenstunden in der Vorlesungszeit höchstens": "Working students: maximum weekly hours during term",
    "Freiwilliges Praktikum ohne Mindestlohn bis": "Voluntary internship without minimum wage up to",
    "Probezeit höchstens": "Maximum probation",
    "Kündigungsfristen des Arbeitgebers nach Betriebszugehörigkeit": "Employer's notice periods by length of service",
    "Befristung ohne Sachgrund höchstens": "Maximum fixed term without objective reason",
    "Befristung ohne Sachgrund: Verlängerungen höchstens": "Fixed term without objective reason: maximum extensions",
    "Befristung in den ersten vier Jahren nach der Gründung höchstens": "Maximum fixed term in the first four years after founding",
    "Befristung ab dem 52. Lebensjahr höchstens": "Maximum fixed term from the age of 52",
    "Gesetzlicher Mindesturlaub": "Statutory minimum leave",
    "Urlaub im Bürostandard": "Leave in the office standard",
    "Übertragener Urlaub verfällt am": "Carried-over leave expires on",
    "Hinweis auf offenen Urlaub spätestens am": "Notice of remaining leave at the latest on",
    "Wochenarbeitszeit im Bürostandard": "Weekly working hours in the office standard",
    "Arbeitstage je Woche im Bürostandard": "Working days per week in the office standard",
    "Probezeit im Bürostandard": "Probation in the office standard",
    "Bewerbungsunterlagen löschen nach der Absage": "Delete application documents after rejection",
    "Talentpool höchstens": "Maximum talent pool period",
    "Personalakte aufbewahren nach dem Austrittsjahr": "Keep the personnel file after the year of leaving",
    "Lohnkonto aufbewahren nach dem Jahr der letzten Eintragung": "Keep the payroll account after the year of the last entry",
    "Arbeitszeitnachweise aufbewahren": "Keep working time records",
    "Löschprotokoll aufbewahren": "Keep the deletion log",
    "Erinnerung vor dem Ende der Probezeit": "Reminder before the end of probation",
    "Erinnerung vor dem Ende einer Befristung": "Reminder before a fixed term ends",
    "Erinnerung: über die Verlängerung einer Befristung entscheiden": "Reminder: decide on extending a fixed term",
    "Erinnerung vor einem Gehaltsgespräch": "Reminder before a salary review",
    "Erinnerung vor dem Ablauf einer Qualifikation": "Reminder before a qualification expires",
    "Erinnerung: Immatrikulationsbescheinigung anfordern": "Reminder: request the enrolment certificate",
    "Erinnerung vor dem Ablauf des Talentpools": "Reminder before the talent pool period ends",
    "Erinnerung an offene Punkte der Checklisten": "Reminder of open checklist items",
    "Erinnerung vor dem Löschen einer Bewerbung": "Reminder before an application is deleted",
    "Größte Personaldatei": "Largest personnel file",
    // Checks of an office value (REGEL_PRUEFTEXTE in @core/lib/regelwerk.js)
    "Unbekannte Regel.": "Unknown rule.",
    "Berechneter Wert — nicht überschreibbar ({quelle}).": "Calculated value — cannot be overridden ({quelle}).",
    "Gesetzlicher Wert — nur lesend ({quelle}, Stand {stand}). Änderungen kommen mit einem Update.": "Statutory value — read only ({quelle}, as of {stand}). Changes come with an update.",
    "Dieser Wert ist nicht überschreibbar ({quelle}).": "This value cannot be overridden ({quelle}).",
    "Bitte eine Zahl eingeben.": "Please enter a number.",
    "Bitte einen Tag im Format MM-TT eingeben.": "Please enter a day as MM-DD.",
    "Dieser Wert steht nicht zur Auswahl.": "This value is not one of the choices.",
    "Bitte Ja oder Nein wählen.": "Please choose yes or no.",
    "Bitte einen Text eingeben.": "Please enter a text.",
    "Mindestens {grenze} {einheit} ({quelle}).": "At least {grenze} {einheit} ({quelle}).",
    "Höchstens {grenze} {einheit} ({quelle}).": "At most {grenze} {einheit} ({quelle}).",
    // Pages /Settings and /People, access notice, areas Kataloge and System
    "Alle Einstellungen der App an einem Ort": "All settings of the app in one place",
    "Bereiche der Einstellungen": "Areas of the settings",
    "Bereiche des Personals": "Areas of personnel",
    "Mitarbeitende, Mitarbeitersuche, Einstellung und Verträge": "Staff, recruiting, onboarding and contracts",
    "Personal wird eingerichtet": "Personnel is being set up",
    "Mitarbeitende, Mitarbeitersuche, Einstellung & Austritt und Verträge kommen als eigene Reiter. Die App funktioniert auch ganz ohne Personaldaten.": "Staff, recruiting, onboarding & offboarding and contracts arrive as tabs of their own. The app works fully without any personnel data.",
    "Personaldaten sind besonders schutzbedürftig und bleiben auf diesem Gerät. Keine Gesundheits-, Religions- oder Gewerkschaftsangaben erfassen.": "Personnel data needs special protection and stays on this device. Do not record health, religion or trade union details.",
    "Hinweis schließen": "Close notice",
    "Personaldaten bleiben lokal — in der Cloud-Fassung nicht verfügbar (bis Phase 74).": "Personnel data stays local — not available in the cloud version (until phase 74).",
    "Nur für Inhaber:innen des Büros.": "Only for the owners of the office.",
    "Mengenregeln und Kataloge pflegen Sie an einer Stelle: in der Ausschreibung (AVA) im Reiter Mengenregeln. Sie gelten dort für alle Leistungsverzeichnisse des Büros.": "You maintain quantity rules and catalogues in one place: in the tendering (AVA), tab Quantity rules. They apply there to every bill of quantities of the office.",
    "Zu den Mengenregeln der AVA": "To the quantity rules of the AVA",
    "Build-Modus": "Build mode",
    "Datenquelle": "Data source",
    "API-Basis": "API base",
    "keine — Daten im Browser (IndexedDB)": "none — data in the browser (IndexedDB)",
    "Cloud (Supabase)": "Cloud (Supabase)",
    "Rolle": "Role",
    "Personal-Zugang": "Personnel access",
    "erlaubt": "granted",
    "nur lokal (Cloud gesperrt)": "local only (cloud locked)",
    "keine Berechtigung": "no permission",
    "Doppelte Einstellungen": "Duplicate settings",
    "Einstellungen konnten nicht gelesen werden:": "Settings could not be read:",
    "keine": "none",
    "Tastenkürzel": "Keyboard shortcuts",
    "? zeigt alle Tastenkürzel, Strg K öffnet die Suche.": "? shows all keyboard shortcuts, Ctrl K opens the search.",
    "Doppelte Zeilen löscht die App nicht: welche den gewünschten Wert trägt, entscheiden Sie.": "The app does not delete duplicate rows: you decide which one holds the intended value.",
    // Weiter mit (src/naechsteSchritte.js)
    "Bericht mit Briefkopf erzeugen": "Create a report with letterhead",
    "Aufbewahrungsfristen einstellen": "Set retention periods",
    // --- Zeit & Honorar 81-01 (Menü, Weiter mit) ---
    // The only i18n.jsx change of phase 81 (HANDOFF §5): navigation.test.js reads the
    // menu texts from this file alone. Everything else of the phase goes into
    // i18nTeile/zeit-honorar-*.js, honorar-*.js and zeit-*.js.
    "Zeit & Honorar": "Time & fees",
    "Zeiterfassung": "Time tracking",
    "Angebot & Auftrag": "Offers & contracts",
    "Projektcontrolling": "Project controlling",
    "Rechnungen in der Buchhaltung": "Invoices in accounting",
    "Zeiten freigeben": "Approve hours",
    "Architektenverträge": "Architect's contracts",
    // --- Fristen, Abwesenheiten, Schriftverkehr 82-01 (Menü, Weiter mit) ---
    // The only i18n.jsx change of phase 82 (HANDOFF §5): navigation.test.js reads the
    // menu texts from this file alone; everything else goes into i18nTeile/buero-orga-*.js
    // and the five lane files.
    "Fristen & Termine": "Deadlines & appointments",
    "Abwesenheiten": "Absences",
    "Schriftverkehr": "Correspondence",
    "Posteingang prüfen": "Check incoming mail",
    "Stunden erfassen": "Record hours",
    "Abwesenheit eintragen": "Enter an absence",
    "Abwesenheiten & Urlaub": "Absences & leave",
    // Area texts live in i18nTeile/<area>.js (one i18n.jsx change per phase, decision list § 5)
    ...TEILE_EN,
  },
};

/**
 * 107-11: adds the English entries of a dictionary part that is NOT on the start path (the entry chunk is near its size budget): a
 * lazily loaded module imports its part file from i18nTeile/ and calls this once at module level, before it renders. Keys that already
 * exist win (no part may override another). The guard test reads every part file as text, lazy or not.
 * @param {Record<string, string>} teil German key → English text
 * @returns {void} changes DICT.en in place
 */
export function englischErgaenzen(teil) {
  const en = /** @type {Record<string, string>} */ (DICT.en);
  for (const [k, v] of Object.entries(teil || {})) if (!(k in en)) en[k] = v;
}

function readStoredLang() {
  try {
    const stored = window.localStorage.getItem("lang");
    if (stored && Object.prototype.hasOwnProperty.call(LANGS, stored)) return stored;
  } catch {
    // localStorage nicht verfuegbar -> Default
  }
  return "de";
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(readStoredLang);

  const setLang = useCallback((next) => {
    const value = Object.prototype.hasOwnProperty.call(LANGS, next) ? next : "de";
    setLangState(value);
    try {
      window.localStorage.setItem("lang", value);
    } catch {
      // Persistenz optional
    }
  }, []);

  const t = useCallback(
    (key) => DICT[lang]?.[key] ?? DICT.de[key] ?? key,
    [lang]
  );

  // Screen readers pick pronunciation from <html lang>; index.html ships "de",
  // so without this an English UI would be read out with German rules (A11Y-I18N-12).
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <I18nContext.Provider value={{ lang, setLang, t }}>
      {children}
    </I18nContext.Provider>
  );
}

// Sanfter Fallback ohne Provider: deutsche Texte, kein Crash.
const FALLBACK = {
  lang: "de",
  setLang: () => {},
  t: (key) => DICT.de[key] ?? key,
};

export function useI18n() {
  return useContext(I18nContext) ?? FALLBACK;
}
