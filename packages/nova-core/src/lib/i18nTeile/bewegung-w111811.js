// Besitzer: W-1118-11 (Arbeitsplan 3.2) — nur diese Datei ändern.
//
// English dictionary part of the movement areas per object: the switch and level in the interior floor plan (MoeblierungsPlan),
// the warning texts of lib/moebelBewegung.js BEWEGUNG_TEXTE, the norm source texts of @core/lib/bewegungsflaeche.js QUELLEN and
// the studio layer "Bewegungsflächen".
//
// Format: one line per entry, "Deutscher Schlüssel": "English text", double quotes.
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Bewegungsflächen": "Movement areas",
  "Maßstab der Bewegungsflächen": "Movement area standard",
  "Standard (DIN 18022 / DIN 18011)": "Standard (DIN 18022 / DIN 18011)",
  "Barrierefrei (DIN 18040-2, 1,20 m)": "Barrier-free (DIN 18040-2, 1.20 m)",
  "Rollstuhlgerecht (DIN 18040-2, 1,50 m)": "Wheelchair accessible (DIN 18040-2, 1.50 m)",
  "Bewegungsfläche je Objekt": "Movement area per object",
  "Konflikt (Hinweis)": "Conflict (note)",
  "Die Bewegungsfläche von {{name}} reicht in eine Wand oder aus dem Raum ({{quelle}}).": "The movement area of {{name}} reaches into a wall or out of the room ({{quelle}}).",
  "{{name}} steht in einer Wand oder ragt aus dem Raum.": "{{name}} stands in a wall or sticks out of the room.",
  "{{name}} hält den seitlichen Wandabstand nicht ein ({{quelle}}).": "{{name}} does not keep the side distance to the wall ({{quelle}}).",
  "Ein Türaufschlag schneidet die Bewegungsfläche von {{name}}.": "A door swing cuts the movement area of {{name}}.",
  "Ein Türaufschlag trifft {{name}}.": "A door swing hits {{name}}.",
  "{{anderes}} steht in der Bewegungsfläche von {{name}} ({{quelle}}).": "{{anderes}} stands in the movement area of {{name}} ({{quelle}}).",
  "{{name}} überlappt {{anderes}}.": "{{name}} overlaps {{anderes}}.",
  "{{name}} hält den seitlichen Abstand zu {{anderes}} nicht ein ({{quelle}}).": "{{name}} does not keep the side distance to {{anderes}} ({{quelle}}).",
  "{{name}} steht in der Bewegungsfläche von {{anderes}}.": "{{name}} stands in the movement area of {{anderes}}.",
  "DIN 18022 (zurückgezogen, übliche Planungsgrundlage)": "DIN 18022 (withdrawn, usual planning basis)",
  "DIN 18011 (zurückgezogen, übliche Planungsgrundlage)": "DIN 18011 (withdrawn, usual planning basis)",
  "Lösungskatalog Blatt 07 (Richtwert)": "Solution catalogue sheet 07 (guide value)",
  "ASR A1.2": "ASR A1.2",
  "DIN 18040-2": "DIN 18040-2",
};
