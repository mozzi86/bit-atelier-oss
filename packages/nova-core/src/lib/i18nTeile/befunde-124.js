// Phase 124 ("Befunde und Wünsche"): English texts of the 124 plans — the ONE part file of the phase (124-10 starts it, later 124
// plans add their keys here). German source text = key.
//
// LAZY part (size budget of the entry chunk, pattern efh-108.js): NOT listed in ./index.js. Every module that shows these texts imports
// this file and calls englischErgaenzen(EN) of ../i18n.jsx once at module level (existing keys win). Today: BitBimStudio.jsx, BimPlan2D.jsx, HaustechnikPlanner.jsx, ExposePanel.jsx.
// The guard (tests/unit/i18nAbdeckung.test.js) refuses a key defined twice.
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  // 124-10 (W-1118-04): floor-to-ceiling window with fixed lower glazing
  "Raumhoch, Festverglasung unten": "Floor-to-ceiling, fixed lower glazing",
  "Absturzsicherung (m)": "Fall protection (m)",
  "Oberkante der festen, absturzsichernden Verglasung über Unterkante Öffnung; leer = Vorgabe nach Absturzhöhe (bis 12 m 0,90 m, darüber 1,10 m, BayBO Art. 36 Abs. 4)":
    "Top of the fixed, fall-protecting glazing above the bottom of the opening; empty = default by fall height (up to 12 m 0.90 m, above 1.10 m, BayBO Art. 36 (4))",
  "Feste Verglasung unten absturzsichernd nach": "Fixed lower glazing, fall-protecting to",
  "(Kategorie A) — Nachweis durch Hersteller oder Prüfzeugnis; Höhe ab Unterkante Öffnung, bei Fußbodenaufbau Brüstung ab OKFF wählen.":
    "(category A) — proof by the manufacturer or a test certificate; height from the bottom of the opening, with a floor build-up choose sill from finished floor.",
  "Kein Riegel: das Element ist niedriger als die Absturzsicherung.": "No transom: the element is lower than the fall protection.",
  "Festverglasung unten, absturzsichernd": "Fixed lower glazing, fall-protecting",
  // 124-10 follow-up (108-13b): type of the floor-length dormer window
  "Fenstertyp": "Window type",
  "Boden-Fenster": "Floor-length window",
  // 124-11 (W-1118-20): glazing per project and per window
  // "Verglasung" itself is a global key (a11y-namen.js)
  "Verglasung des Projekts: gilt für jedes Fenster ohne eigenen Wert (Raumklima, Bauphysik, IFC). Leer = Dreifachverglasung Ug 0,6 / Uw 0,8 W/(m²K), g 0,50 (Annahme).":
    "Project glazing: applies to every window without its own value (room climate, building physics, IFC). Empty = triple glazing Ug 0.6 / Uw 0.8 W/(m²K), g 0.50 (assumption).",
  "g-Wert": "g-value",
  "leer = Verglasung des Projekts": "empty = project glazing",
  "Verglasung (Projektvorgabe)": "Glazing (project default)",
  // 2.8 (block 2): habitable room and window-area proof (W-1118-26), underfloor heating (W-1118-12), chimney (W-1118-07)
  "Aufenthaltsraum": "Habitable room",
  "Fensterfläche": "Window area",
  "kein Aufenthaltsraum": "not a habitable room",
  "Rohbaumaß der Fenster mindestens 1/8 der Netto-Grundfläche": "raw window opening at least 1/8 of the net floor area",
  "Fußbodenheizung": "Underfloor heating",
  "keine Angabe": "not stated",
  "Fußbodenheizung: {{n}} Räume, {{a}} m² ({{p}} % der Raumfläche) — Vorlauf ca. {{v}} °C": "Underfloor heating: {{n}} rooms, {{a}} m² ({{p}} % of the room area) — flow approx. {{v}} °C",
  "{{n}} Räume ohne Angabe": "{{n}} rooms not stated",
  "ab Geschoss": "from storey",
  "unterstes": "lowest",
  "Züge / Zug (m)": "Flues / flue (m)",
  "Züge": "Flues",
  "Zug (m)": "Flue (m)",
  "Kaminmündung weniger als 0,40 m über First (MFeuV § 9 Abs. 1)": "Chimney mouth less than 0.40 m above the ridge (MFeuV § 9 (1))",
  // W-1118-24: light well of a basement window
  "Lichtschacht": "Light well",
  "mit Lichtschacht": "with light well",
  "ohne Lichtschacht": "without light well",
  "Schachttiefe (m)": "Well depth (m)",
  "Schachtbreite (m)": "Well width (m)",
  "Lichte Tiefe vor der Außenfläche der Wand; leer = 0,40 m (Annahme: übliches Fertigteil)": "Clear depth in front of the outer face of the wall; empty = 0.40 m (assumption: usual precast unit)",
  "Lichte Breite längs der Wand; leer = Fensterbreite + 2 × 0,10 m": "Clear width along the wall; empty = window width + 2 × 0.10 m",
  "Rost": "Grating",
  "Maschenrost": "Mesh grating",
  "Gitterrost begehbar, abhebegesichert": "Grating, walk-on, lift-off protected",
  "Gitterrost befahrbar": "Grating, drive-over",
  "Schachthöhen": "Well heights",
  "UK {{u}} · OK Rost {{o}} · {{h}} m": "Bottom {{u}} · top of grating {{o}} · {{h}} m",
  "Oberkante Rost = maßgebendes Gelände an der Außenkante des Schachts (höchster Punkt, Höhen je Gebäudeecke)": "Top of grating = governing ground at the outer edge of the well (highest point, heights per building corner)",
  "Kein Gelände modelliert: Oberkante Rost = Sturz des Fensters (Annahme)": "No ground modelled: top of grating = window head (assumption)",
  "Brüstung {{m}} m unter Gelände ohne Lichtschacht — Lichtschacht, Abgrabung oder dichtes Festelement vorsehen (Hinweis, keine Sperre).": "Sill {{m}} m below the ground without a light well — provide a light well, an excavation or a sealed fixed light (hint, not a block).",
  "Lichtschacht tiefer als 1,30 m — Aufstockelement, Ortbetonschacht oder Abgrabung prüfen (Hinweis).": "Light well deeper than 1.30 m — check an extension piece, a cast-in-place shaft or an excavation (hint).",
  // W-1118-27: clear height per storey
  "lichte Höhe": "clear height",
  "Lichte Höhe = OK Fertigfußboden bis UK Rohdecke ({{d}} m Decke). Eingabe ändert die Geschosshöhe um die Differenz.": "Clear height = top of finished floor to the underside of the structural slab ({{d}} m slab). An entry changes the storey height by the difference.",
};
