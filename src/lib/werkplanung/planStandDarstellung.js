// planStandDarstellung — look of the model state of a filed plan (106-11), shared by the plan list (Werkplanung) and the page "Pläne".
// Word, sign and border form carry the meaning, the token class only adds colour (never colour alone).
//
// In:  the status of planStandVergleich() (@core/lib/zeigen/planStand.js) or "laedt" while the current state loads.
// Out: STAND_DARSTELLUNG[status] = {wort (German i18n key), zeichen, klasse}. Pure data.

/** @type {Readonly<Record<string, {wort: string, zeichen: string, klasse: string}>>} */
export const STAND_DARSTELLUNG = Object.freeze({
  aktuell: { wort: "aktuell", zeichen: "✓", klasse: "border-solid border-erfolg text-erfolg" },
  veraltet: { wort: "veraltet", zeichen: "!", klasse: "border-dashed border-warnung text-warnung" },
  unbekannt: { wort: "unbekannt", zeichen: "?", klasse: "border-dotted border-muted-foreground text-muted-foreground" },
  ohne: { wort: "kein Modellstand", zeichen: "–", klasse: "border-dotted border-border text-muted-foreground" },
  laedt: { wort: "wird geprüft …", zeichen: "…", klasse: "border-dotted border-border text-muted-foreground" },
});
