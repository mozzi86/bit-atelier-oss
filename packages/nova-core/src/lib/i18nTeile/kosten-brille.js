// kosten-brille.js (23.12.2026): English texts of the cost lens of the BIM studio's 3D view (legend, switches, hints, the
// block of the selected element, scale and cost group names). German source text = key.
//
// LAZY part (size budget of the entry chunk, pattern ueberschreibung-55.js): NOT listed in ./index.js. Every module that shows
// these texts imports this file and calls englischErgaenzen(EN) of ../i18n.jsx once at module level (existing keys win).
// Today: KostenLegende.jsx (the BIM studio shows these texts only through it) and CostControl.jsx (the group name "Außenwände" of
// the comparison of model and BoQ, @core/lib/modellAbgleich.js MODELL_GRUPPEN).
// Keys already defined elsewhere (i18n.jsx or another part) are NOT repeated — the i18nAbdeckung guard forbids duplicates.
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  "Kosten am Bauteil": "Cost per element",
  "Was jedes Bauteil kostet — Farbe und Betrag auf der Fläche": "What each element costs — colour and amount on its surface",
  "Einklappen": "Collapse",
  "Ausklappen": "Expand",
  "Kosten werden geladen …": "Loading costs …",
  "Kein Projekt gewählt – ohne Projekt gibt es keine Kosten.": "No project selected – there are no costs without a project.",
  "Die Kosten kommen aus dem Modul Ausschreibung. Es ist in dieser Ausgabe nicht enthalten.": "The costs come from the tender module, which is not part of this edition.",
  "Kosten nicht geladen": "Costs not loaded",
  "Dieses Projekt hat noch kein LV mit Preisen. Die Brille färbt erst, wenn Positionen mit Menge und Einheitspreis vorliegen.":
    "This project has no priced bill of quantities yet. The lens colours elements once positions have a quantity and a unit price.",
  "Kein Betrag liegt auf einem Bauteil: Den Positionen fehlt die Kostengruppe nach DIN 276 oder ein Modellfilter.":
    "No amount lies on an element: the positions lack a cost group (DIN 276) or a model filter.",
  "Bauteile mit Betrag, die die 3D-Ansicht gerade nicht zeigt: Ebene aus, Erdbau, Bauteile ohne eigenes Netz.":
    "Elements with an amount that the 3D view does not show right now: layer off, earthworks, elements without a mesh of their own.",
  "Ausgeblendet oder nicht gezeichnet": "Hidden or not drawn",
  "Nicht zuordenbar": "Not attributable",
  "Skala": "Scale",
  "Farbe nach": "Colour by",
  "Betrag des Bauteils": "Amount of the element",
  "Betrag je m²": "Amount per m²",
  "Schrift": "Lettering",
  "Betrag auf der Fläche zeigen": "Show the amount on the surface",
  "Brutto (mit Umsatzsteuer)": "Gross (with VAT)",
  "Mit Preissteigerung bis zur Ausführung": "With price escalation until execution",
  "Die Verteilung weicht von der Kostenschätzung ab": "The split differs from the cost estimate",
  "Gewähltes Bauteil": "Selected element",
  "Position ohne Text": "Position without text",
  "Auf diesem Bauteil liegt kein Betrag des LV.": "No amount of the bill of quantities lies on this element.",
  "am Bauteil verknüpft": "linked to the element",
  "über Modellfilter": "by model filter",
  "über die Kostengruppe": "by cost group",
  "alle Beträge": "all amounts",
  "weniger als": "less than",
  "Grün": "Green",
  "Hell ist günstig, dunkel ist teuer": "Light is cheap, dark is expensive",
  "Grün ist günstig, Rot ist teuer": "Green is cheap, red is expensive",
  "Eine Farbe je Kostengruppe nach DIN 276": "One colour per cost group (DIN 276)",
  "Baugrube / Erdbau": "Excavation / earthworks",
  "Gründung, Unterbau": "Foundation, substructure",
  "Außenwände": "External walls",
  "Sonstige Baukonstruktionen": "Other building constructions",
  "Technische Anlagen": "Technical installations",
  "Andere Kostengruppen": "Other cost groups",
  "Leuchtend": "Glowing",
  "Auf Farbfläche": "On a coloured surface",
  "Stückweise, ohne Fläche": "By piece, without an area",
  "Positionen ohne Kostengruppe": "Positions without a cost group",
  "Reserve": "Contingency reserve",
  "GU-Zuschlag": "General contractor surcharge",
  "Weitere Baunebenkosten (KG 700)": "Further ancillary costs (KG 700)",
  // 24.12.2026: the model differs from the state the BoQ was last checked against (sentence itself: kettenstand.js)
  "Die Beträge kommen aus dem LV und zeigen noch den geprüften Stand.": "The amounts come from the BoQ and still show the state that was checked.",
};
