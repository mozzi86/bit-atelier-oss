// fix/projekt-daten-sync: English texts of the project data consistency fixes (plot area, bodies, workshop type, variants,
// element counts, planner autosave). German source text = key.
//
// LAZY part (size budget of the entry chunk, pattern efh-108.js): NOT listed in ./index.js. Every module that shows these texts
// imports this file and calls englischErgaenzen(EN) of ../i18n.jsx once at module level (existing keys win).
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  // issue 1: plot area
  "Gespeichertes Grundstück": "Saved plot",
  "dieselbe Fläche wie Baufeld-Planung und Massing": "the same area as site planning and massing",
  "Neu gezeichnete Parzelle": "Newly drawn parcel",
  "„Standort übernehmen“ ersetzt das gespeicherte Grundstück, ✕ verwirft die Zeichnung.": "\"Standort übernehmen\" replaces the saved plot, ✕ discards the drawing.",
  "wird mit „Standort übernehmen“ als Grundstück gesetzt.": "is set as the plot with \"Standort übernehmen\".",
  "Andere Werte für dieses Grundstück": "Other values for this plot",
  "zuletzt gespeicherte Fläche": "last saved area",
  "gerechnet wird mit der gezeichneten Grundstücksgrenze; welche Fläche stimmt, bitte prüfen.": "the drawn plot boundary is used; please check which area is correct.",
  // issue 2: bodies of the site planning vs massing
  "davon Baufeld": "of which building envelope",
  "Baukörper-Grundfläche": "body footprint",
  "sonstige": "other",
  "Massing / Gebäudemodell rechnet mit dem Hauptbaukörper": "Massing / building model uses the main body",
  "Nicht im Massing": "Not in the massing",
  "Kein Baukörper hier entspricht dem Hauptbaukörper.": "No body here matches the main body.",
  "hier (Hauptbaukörper)": "here (main body)",
  "Baufeld-Planung": "Site planning",
  // issue 4: variants
  "Wohneinheiten fest": "Fixed dwellings",
  // issue 3: workshop vs project
  "Auf Einfamilienhaus umstellen": "Switch to single-family house",
  // issue 5: status bar
  "Erzeugt aus dem Gebäudemodell, nicht gezeichnet": "Generated from the building model, not drawn",
  // issue 6: planner autosave
  "speichert …": "saving …",
  "Änderungen werden automatisch gespeichert": "Changes are saved automatically",
  "Werkstatt": "Workshop",
  // follow-up: authoritative plot area, setback privilege, project typology (proposal)
  "Gezeichnete Parzelle": "Drawn parcel",
  "maßgeblich": "authoritative",
  "Maßgebliche Grundstücksfläche": "Authoritative plot area",
  "GRZ/GFZ rechnen mit der maßgeblichen Fläche.": "Site coverage and floor area ratios use the authoritative area.",
  "Keine maßgebliche Fläche — es gilt die gezeichnete Parzelle.": "No authoritative area — the drawn parcel applies.",
  "Fläche m²": "Area m²",
  "Quelle, z. B. B-Plan": "Source, e.g. development plan",
  "Als maßgeblich setzen": "Set as authoritative",
  "Fläche und Quelle angeben.": "Enter area and source.",
  "Projekt-Typologie gespeichert": "Project typology saved",
  "Projekt-Typologie": "Project typology",
  "nicht festgelegt": "not set",
  "Wohneinheiten des Projekts": "Dwellings of the project",
  "Gilt": "Applies",
  "Typologie offen": "Typology open",
  "Keine Wohneinheiten im Projekt festgelegt.": "No dwellings set in the project.",
  "privilegiert (BayBO Art. 6 Abs. 7)": "privileged (BayBO Art. 6 (7))",
  "nicht privilegiert": "not privileged",
  "Hauptgebäude": "Main building",
  "Garage": "Garage",
  "Carport": "Carport",
  "Nebenanlage": "Ancillary building",
  "Umstellen auf": "Switch to",
  "Doppelhaus": "Semi-detached house",
  "Reihenhaus": "Terraced house",
  "Mehrfamilienhaus": "Multi-family house",
  "aus dem Projekt": "from the project",
  "aus den Massing-Kennzahlen": "from the massing figures",
  "aus der Typologie": "from the typology",
  "mittlere Wandhöhe über 3 m": "mean wall height above 3 m",
  "mehr als 9 m an einer Grundstücksgrenze": "more than 9 m on one plot border",
  "mehr als 15 m Grenzbebauung insgesamt": "more than 15 m of border buildings in total",
  "ohne Grundstück nicht prüfbar": "not checkable without a plot",
  "Seite": "Page",
  // run-B review, finding 1: one BGF wording
  "BGF gesamt (DIN 277, inkl. KG)": "GFA total (DIN 277, incl. basement)",
  "BGF oberirdisch": "GFA above ground",
  "GFZ (Vollgeschosse)": "FAR (full storeys)",
  "GFZ = Geschossfläche der Vollgeschosse (BauNVO § 20 Abs. 3) / Grundstücksfläche; Kellergeschoss nicht mitgerechnet": "FAR = floor area of the full storeys (BauNVO § 20 (3)) / plot area; basement not counted",
  "DIN 277, alle Geschosse · kein Untergeschoss": "DIN 277, all storeys · no basement",
  "Geschosse über Gelände · {{n}} Geschosse": "storeys above ground · {{n}} storeys",
  "davon KG": "of which basement",
  "Aus Gebäudemodell": "From the building model",
  "Gebäudefläche laut Projektakte (von Hand eingetragen)": "Building area from the project file (typed in by hand)",
  "oberird.": "above gr.",
  // run-B review, finding 3
  "Einfamilienhaus ohne Räume im Modell.": "Single-family house without rooms in the model.",
  "Grundriss mit Räumen erzeugen": "Generate floor plan with rooms",
  // run-B review round 3: WoFlV from the rooms
  "aus Räumen (WoFlV)": "from the rooms (WoFlV)",
  "Zonenfläche": "Zone area",
  "Zonen": "Zones",
  "Wandanteile": "wall shares",
  "über 3 Steigungen inkl. Podest, § 3 Abs. 3 Nr. 2 WoFlV": "more than 3 risers incl. landing, § 3 (3) no. 2 WoFlV",
  "Höhe < 2 m (§ 4 Nr. 1/2)": "height < 2 m (§ 4 no. 1/2)",
  "teils aus Räumen, teils Pauschale": "partly from rooms, partly flat value",
  "Aus Räumen: lichte Maße (§ 3 Abs. 1) — Außenwand ganz, Innenwand zur Hälfte abgezogen, der Grundriss ist die Außenkante (D-BW-02); lichte Höhe = Geschosshöhe − 0,35 m [ASSUMED].": "From the rooms: clear dimensions (§ 3 (1)) — exterior wall fully, partition by half deducted, the footprint is the outer edge (D-BW-02); clear height = storey height − 0.35 m [ASSUMED].",
  // run-B review round 3: room-quality preset
  "Wohn-Vorgabe": "residential standard",
  "Wohn-Vorgabe — keine eigene Gewerbe-Vorgabe hinterlegt": "residential standard — no commercial standard defined",
  "Wohn-Vorgabe — auch auf Gewerbeeinheiten angewendet": "residential standard — also applied to commercial units",
  // D-BW-02 decided: walls inside; unit card from the rooms
  "= Außenkante, Wände liegen innen; Wohnfläche nach Wandabzug (D-BW-02)": "= outer edge, walls lie inside; living area after wall deduction (D-BW-02)",
  "WoFlV aus Räumen": "WoFlV from rooms",
  "Katalogwert (ohne Räume)": "catalogue value (no rooms)",
};
