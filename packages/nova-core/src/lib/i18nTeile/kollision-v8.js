// English dictionary part of the clash tick list structure ↔ building services (PLAN-10X V8, 13.12.2026):
// KollisionsListeKarte.jsx (HVAC tab › Kollisionen), the exports of @designer/lib/kollisionStatus.js and (V8b) the line height
// field of the network editor, and the exposé sheet of the plan set (stage 3).
// Keys of the core module's own sentences ("Träger", "tragende Wand", …) live in plansatz-w111821.js.
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Kollisionen": "Clashes",
  "Kollisionen Tragwerk / TGA": "Clashes structure / building services",
  "Leitungen des Netzes gegen Träger, Stützen und tragende Wände desselben Geschosses — nur Draufsicht, Höhen nicht geprüft.":
    "Network lines against beams, columns and load-bearing walls of the same storey — plan view only, heights not checked.",
  "akzeptiert": "accepted",
  "Keine Kollision in diesem Geschoss.": "No clash on this storey.",
  "Keine Kollision gefunden. Leitungen zeichnen Sie im Reiter Netz, Träger im Tragwerk.":
    "No clash found. Draw lines in the Network tab, beams in the structure plan.",
  "{n} gespeicherte Entscheidungen ohne aktuellen Befund (Leitung umgelegt) — sie bleiben erhalten.":
    "{n} stored decisions without a current finding (line rerouted) — they are kept.",
  "BCF": "BCF",
  "CSV": "CSV",
  "Als Protokoll anlegen": "Create as minutes",
  "Nichts offen — kein Protokoll angelegt.": "Nothing open — no minutes created.",
  "Protokoll {n} angelegt (Berichte › Protokolle).": "Minutes {n} created (Reports › Minutes).",
  "Protokoll nicht angelegt": "Minutes not created",
  "Kollision akzeptiert": "Clash accepted",
  "Kollision Tragwerk / TGA": "Clash structure / building services",
  "TGA-Planung": "Building services planning",
  "Aus der Kollisionsprüfung Tragwerk / TGA (Draufsicht, Höhen nicht geprüft).":
    "From the clash check structure / building services (plan view, heights not checked).",
  "Befund": "Finding",
  // V8b: line height in the network editor (TgaNetzEditor)
  "Höhe Leitungsachse über Rohfußboden (m)": "Line axis height above structural floor (m)",
  // stage 3: exposé sheet of the plan set (exposeBlatt.js)
  "Exposé": "Exposé",
  "Kennzahlen": "Key figures",
  "Grobkosten KG 300+400 netto": "Rough cost KG 300+400 net",
  "Keine Kennzahlen — Gebäudemodell ohne Grundfläche.": "No key figures — building model without a footprint.",
  "Flächen und Kosten sind Richtwerte aus dem Entwurfsmodell, keine DIN-277-Berechnung und kein Kostenanschlag.":
    "Areas and costs are guide values from the design model, not a DIN 277 calculation and not a cost estimate.",
};
