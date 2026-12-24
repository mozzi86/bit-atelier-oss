// 115-13 part 2 / 108-07: English texts of the winder stair, the railing fields and their DIN 18065 / BayBO warnings in the stair
// inspector, and of the stair tool of the building model. German source text = key.
//
// LAZY part (size budget of the entry chunk, pattern treppe-115-13.js): NOT listed in ./index.js. TreppeInspektor.jsx and BitBimStudio.jsx
// import it and call englischErgaenzen(EN) of ../i18n.jsx. Keys that already exist in another part ("Geländer" in steckbrief-97.js,
// "Füllung" in ueberschreibung-55.js, "nicht festgelegt" in projekt-daten-sync.js, "links"/"rechts", the 115-13 stair types in
// treppe-115-13.js) are not repeated — the guard (tests/unit/i18nAbdeckung.test.js) refuses a key defined twice.
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  "viertelgewendelt": "quarter-turn with winders",
  "Gerader Teil vor der Wendelung (m)": "Straight part before the turn (m)",
  "beidseitig": "both sides",
  "keines": "none",
  "Geländerhöhe (m)": "Railing height (m)",
  "Stäbe": "Bars",
  "Glas": "Glass",
  "keine (nur Handlauf)": "none (handrail only)",
  "Flachstahl (filigran)": "Flat steel (slender)",
  "Wandhandlauf": "Wall handrail",
  "Rundstab Edelstahl": "Round stainless steel bars",
  "Handlauf": "Handrail",
  "Stahl": "Steel",
  "Edelstahl": "Stainless steel",
  "Holzoptik": "Wood look",
  "Auftritt innen": "Inner going",
  "verzogene Stufen": "winders",
  "Auftritt an der Innenseite der Wendelung unter 10 cm (DIN 18065)": "Going at the inner edge of the winders below 10 cm (DIN 18065)",
  "Treppe ohne Handlauf und Geländer (DIN 18065, BayBO Art. 32)": "Stair without handrail and railing (DIN 18065, BayBO Art. 32)",
  "Geländer unter 0,90 m (DIN 18065, BayBO Art. 36)": "Railing below 0.90 m (DIN 18065, BayBO Art. 36)",
  "Handlauf über 1,15 m (DIN 18065)": "Handrail above 1.15 m (DIN 18065)",
  "Geländer ohne Füllung: Öffnungen über 12 cm (DIN 18065)": "Railing without infill: openings over 12 cm (DIN 18065)",
  "Treppe: die Laufrichtung weiter vom Antritt entfernt klicken": "Stair: click the direction further away from the start",
  "Treppe: Antritt klicken, dann in Laufrichtung klicken (15°-Fang, Alt = frei) · Esc bricht ab": "Stair: click the start, then click in the walking direction (15° snap, Alt = free) · Esc cancels",
};
