// 12.12.2026: English texts of the cost control card "Skizze → Mengen → LV" (SkizzeLvKarte.jsx, @ava/lib/skizzeZuLv.js).
//
// Keys that exist elsewhere (Länge/Breite/Geschosshöhe (m), Bauart) are reused. The long sentences only the card
// shows are in the lazy part bibliothek-1223.js (entry chunk budget).
//
// In:  nothing. Out: EN, merged into DICT.en through ./index.js.

/** @type {Record<string, string>} */
export const EN = {
  "Skizze → Mengen → LV": "Sketch → quantities → bill of quantities",
  "Innenwände je Geschoss (m)": "Inner walls per storey (m)",
  "Mauerwerk": "Masonry",
  "Stahlbeton": "Reinforced concrete",
  "Stahl-Ständerwerk": "Light steel framing",
  "Wandfläche": "Wall area",
  "Beton": "Concrete",
  "Bewehrung": "Reinforcement",
  "Stahl Ständerwerk": "Steel framing",
  "{n} LV-Positionen, netto": "{n} items, net",
  "Übernahme fehlgeschlagen: {f}": "Apply failed: {f}",
};
