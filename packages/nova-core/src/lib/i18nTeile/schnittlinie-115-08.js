// 115-08 (W-1115-08): English texts of the section lines A-A / B-B in the floor plan (drag across, turn the view round) and of the
// section position in the studio. German source text = key.
//
// LAZY part (pattern efh-108.js): NOT listed in ./index.js. BimPlan2D.jsx and BitBimStudio.jsx import it and call
// englischErgaenzen(EN) of ../i18n.jsx once at module level (existing keys win; the guard tests/unit/i18nAbdeckung.test.js refuses a
// key defined twice).
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  "ziehen zum Verschieben": "drag to move",
  "Blickrichtung umkehren": "Turn the view direction round",
  "Schnittlage": "Section position",
  "Schnittlage zurücksetzen": "Reset section position",
  "Blick umkehren": "Turn view round",
  "Blickrichtung umkehren: was vor der Schnittlinie liegt, wird weggeschnitten — umgedreht sieht man die andere Seite": "Turn the viewing direction round: what lies in front of the section line is cut away — turned round, you see the other side",
  "Schnittlinie im Grundriss ziehen, Buchstabe anklicken dreht die Blickrichtung": "Drag the section line in the floor plan; click a letter to turn the view direction round",
  "Schnittlinien": "Section lines",
};
