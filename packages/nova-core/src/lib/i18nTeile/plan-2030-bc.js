// Plan 2030, blocks B and C: English texts added after the first delivery. German source text = key.
//
// LAZY part (size budget of the entry chunk, pattern plan-2030-d.js): NOT listed in ./index.js. Every module that shows these texts imports
// this file and calls englischErgaenzen(EN) of ../i18n.jsx once at module level.
//
// In:  nothing. Out: EN.

/** @type {Record<string, string>} */
export const EN = {
  "Im Projekt nicht mehr gefunden, Ihr geänderter Text blieb stehen – bitte prüfen oder entfernen.": "No longer found in the project; your changed text was kept. Please check or remove it.",
  "Der Export nennt nur den gerundeten Median, keine Spanne: Kleinster und größter Wert gehören immer zu einem einzelnen Projekt.": "The export gives the rounded median only, no range: the smallest and largest values always belong to a single project.",
  "Vorgänge ohne gültigen tatsächlichen Beginn und Ende (im Bauablauf nachtragen; bis dahin fehlt die Bauzeit ihres Projekts): {n}": "Tasks without valid actual start and end (add them in the construction schedule; until then the construction time of their project is missing): {n}",
  "Ältere große Prüfberichte, von denen nur der Titel durchsucht wird: {n}. In der Prüf-Suite einmal zum Vergleich wählen, dann zählt auch ihr Inhalt.": "Older large check reports searched by title only: {n}. Choose them once for comparison in the check suite, then their content counts as well.",
  "Das Projekt konnte nicht gelesen werden – der Ablauf startet nicht, solange unklar ist, ob es ein NDA-Projekt ist.": "The project could not be read; the flow does not start while it is unclear whether this is an NDA project.",
  "NDA-Projekt: Die Projektdaten gehen nicht an ein Sprachmodell außerhalb dieses Rechners. Unter „Verbindungen“ ein lokales Modell wählen.": "NDA project: the project data do not go to a language model outside this computer. Choose a local model under “Connections”.",
  "Durchsucht Schreiben, Protokolle, Bautagebuch, Prüfberichte, Tickets, Nachträge, LV-Texte und Bürostandards aller Projekte, die Sie sehen dürfen. Die Suche läuft auf diesem Rechner. Die Wissenssuche der KI-Agenten lässt NDA-Projekte aus; andere Lesewerkzeuge verbundener Agenten liefern Texte aus NDA-Projekten.": "Searches letters, minutes, site diary, check reports, tickets, change orders, LV texts and office standards of all projects you may see. The search runs on this computer. The knowledge search of the AI agents leaves NDA projects out; other reading tools of connected agents do return texts from NDA projects.",
};
