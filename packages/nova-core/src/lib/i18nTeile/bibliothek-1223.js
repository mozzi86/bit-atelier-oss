// 23.12.2026: English texts of the corrections to the office library (findings BIB-2, BIB-4, BIB-8, BIB-9): object templates in the
// settings (KatalogeBereich.jsx), component sheets (BauteilZeichnungen.jsx), sketch → LV (SkizzeLvKarte.jsx).
//
// Lazy part (entry chunk budget): not in ./index.js, the three components that show the texts add it with englischErgaenzen().
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  "Nichts gespeichert: Diese Maße mit diesem Preis stehen schon im Grundbestand.": "Nothing saved: these dimensions with this price are already in the base stock.",
  "Nicht übernommene Vorlage „{s}“ löschen?": "Delete the template “{s}” that was not taken over?",
  "Die Bürovorlage „{alt}“ ({ep_alt}) hat schon diese Maße. Durch „{neu}“ ({ep_neu}) ersetzen?": "The office template “{alt}” ({ep_alt}) already has these dimensions. Replace it with “{neu}” ({ep_neu})?",
  "EP netto: Zahl größer 0 angeben": "Unit price net: enter a number greater than 0",
  "Maße geändert – die LV-Position gilt noch für die Maße der Bürovorlage. Text und Preis im LV prüfen.": "Dimensions changed – the item still holds for the dimensions of the office template. Check its text and price in the bill of quantities.",
  "{f} — {n} Skizzen-Positionen stehen noch im LV, der Umriss fehlt im Modell. Bitte diese Positionen löschen und neu übernehmen.": "{f} — {n} sketch items are still in the bill of quantities, the outline is missing in the model. Please delete these items and apply again.",
  // long sentences of the card "Skizze → Mengen → LV" itself (short ones: skizze-lv.js)
  "Maße eingeben: die Hülle entsteht wie im BIM-Studio, Mengen und LV-Positionen mit angenommenen Kennwerten folgen sofort.": "Enter dimensions: the shell is built as in the BIM studio, quantities and items with assumed rates follow at once.",
  "Umriss und LV ins Projekt übernehmen": "Apply outline and bill of quantities to the project",
  "Umriss und {n} LV-Positionen übernommen": "Outline and {n} items applied",
  "Das LV hat schon Positionen aus einer Skizze — erst löschen, dann neu übernehmen.": "The bill of quantities already has items from a sketch — delete them first, then apply again.",
};
