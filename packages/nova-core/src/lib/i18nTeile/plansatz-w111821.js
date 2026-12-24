// W-1118-21 (plan set with dimension chains): English texts of the plan output in BitBimStudio.
// Format and guard as in every part file (tests/unit/i18nAbdeckung.test.js).
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Plansatz mit Maßketten als PDF": "Plan set with dimension chains as PDF",
  "Alle Geschosse als Grundriss mit Maßketten, beide Schnitte, vier Ansichten und die Isometrie in einem PDF.": "Every storey as a floor plan with dimension chains, both sections, four elevations and the isometric view in one PDF.", // 10x V2: isometric sheet added
  "Isometrie": "Isometric view",
  // 12.12.: roof use on the isometric sheet (dachBelegung.js)
  "PV {{kwp}} kWp — {{n}} von {{m}} Modulen passen aufs Dach": "PV {{kwp}} kWp — {{n}} of {{m}} modules fit on the roof",
  "PV {{kwp}} kWp — {{n}} Module": "PV {{kwp}} kWp — {{n}} modules",
  "Gründach {{m2}} m²": "Green roof {{m2}} m²",
  // 14.12.: exposé after the Musterhaus check (project cost stage, living area of a house without apartment zones)
  "Wohnfläche (Raumflächen ab EG, ohne WoFlV-Abzüge)": "Living area (room areas from the ground floor, without WoFlV reductions)",
  "Kosten aus dem Kostenstand des Projekts (Abgrenzung siehe dort); Flächen sind Richtwerte aus dem Entwurfsmodell, keine DIN-277-Berechnung.": "Cost from the project's cost stage (scope as recorded there); areas are guide values from the design model, not a DIN 277 calculation.",
  "Gelände {{min}} bis {{max}} m bezogen auf ±0,00": "Terrain {{min}} to {{max}} m relative to ±0.00",
  "über {{grad}}° Neigung nicht begrünt": "not greened above {{grad}}° pitch",
  // 13.12.: apartment colours on the floor plans (wohnungsFarben.js)
  "1-Zimmer": "1 room",
  "2-Zimmer": "2 rooms",
  "3-Zimmer": "3 rooms",
  "4-Zimmer": "4 rooms",
  "5 Zimmer und mehr": "5 rooms and more",
  "Wohnungen": "apartments",
  // 13.12.: clash check structure / building services on the floor plans (kollisionTragwerkTga.js)
  "Träger": "beam",
  "tragende Wand": "load-bearing wall",
  "Leitung durch Stütze – umlegen": "line through a column – reroute",
  "Durchbruch oder Unterführung mit Tragwerksplanung klären": "agree opening or routing below with the structural engineer",
  "Kollisionen Tragwerk / TGA (Draufsicht, Höhen nicht geprüft)": "Clashes structure / building services (plan view, heights not checked)",
  "Isometrie von Südost — Maße entlang der Achsen maßstäblich, Schrägen nicht": "Isometric view from the south-east — lengths along the axes to scale, slanted edges not",
  "Maßstab des Plansatzes": "Scale of the plan set",
  "Plansatz 1:{{m}} erstellt — {{n}} Blätter ({{liste}}), maßstäblich, Grundrisse mit Maßketten, Ansichten mit Gelände.": "Plan set 1:{{m}} created — {{n}} sheets ({{liste}}), true to scale, floor plans with dimension chains, elevations with the terrain.",
  "Achtung: {{n}} Maßkette(n) gehen nicht auf das Gesamtmaß auf.": "Warning: {{n}} dimension chain(s) do not add up to the overall length.",
  "Plansatz fehlgeschlagen": "Plan set failed",
  "Durchbruch {nr} beantragt (Werkplanung › Durchbrüche).": "Opening {nr} requested (Detail design › Openings).",
  "Durchbruch nicht angelegt": "Opening not created",
  "CO₂ aus Bauteilkatalog (A1–A3, C3–C4)": "CO₂ from the component catalogue (A1–A3, C3–C4)",
  "Lebenszykluskosten 50 Jahre (DIN 18960)": "Life-cycle costs 50 years (DIN 18960)",
  "Oberirdische Stellplätze erzeugen": "Generate surface parking",
  "Feldlänge": "Field length",
  "Sperrstreifen": "Blocked strip",
  "{n} Stellplätze, {b} Bäume, {r} Reihen": "{n} stalls, {b} trees, {r} rows",
  "mit Tiefgarage {v} von {e} erforderlich": "with garage {v} of {e} required",
  "übernehmen": "apply",
  "Variantenraum und Pareto-Front": "Variant space and Pareto front",
  "{n} Varianten gerechnet, {f} liegen auf der Pareto-Front: keine andere zulässige Variante ist in allen Zielgrößen zugleich besser. Richtwerte [ASSUMED], keine Auswahl durch die KI.": "{n} variants computed, {f} lie on the Pareto front: no other admissible variant is better in every target at once. Guide values [ASSUMED], no choice by the AI.",
  "Strategie": "Strategy",
  "Parameter": "Parameters",
  "Lebenszykluskosten": "Life-cycle costs",
  "CO₂": "CO₂",
  "A/V": "A/V",
  "Wohnfläche/BGF": "Living area/GFA",
  "Warum auf der Front": "Why on the front",
  "beste der Front bei": "best of the front in",
  "keine andere zulässige Variante ist in allen Zielgrößen besser": "no other admissible variant is better in every target",
  "lädt …": "loading …",
  "Bauteile am Stichtag": "Elements at the date",
  "sichtbar (in Bau oder fertig)": "visible (under construction or finished)",
  "Keine Bauteile im Modell dieses Projekts.": "No elements in the model of this project.",
  "Automatische Fenster zählen je Fassadenseite und Geschoss als ein Bauteil.": "Automatic windows count as one element per facade side and storey.",
  "Zuordnung: IFC-GUIDs im Vorgang, sonst Wortlaut des Vorgangs (Bauteilart, Geschoss; Richtwert). Bauteile ohne Vorgang gelten nie als gebaut.": "Link: IFC GUIDs in the task, else the wording of the task (element kind, storey; guide value). Elements without a task never count as built.",
};
