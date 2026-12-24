// rollenAblauf.js — a flow of AI roles that hand over to each other (Plan 2030 C4): checker → estimator → planner → reviewer.
//
// The state machine only; the calls run in WorkflowBuilder.jsx. Rules:
//  - A role never writes. It returns a text and proposals; the person takes a proposal over (then it becomes a ticket) or rejects it.
//  - After every role the flow stops until the person hands over ("wartet" → "freigegeben"). No role runs on unapproved input.
//  - Results of earlier roles travel as data blocks (llmSchutz.js), not as instructions; so do the project's ticket titles.
//  - Every call is logged at its step: start, duration, size of what was handed over, outcome — repeated calls included.
//
// Stored as entity AgentenAblauf {project_id, name, begonnen, schritte: Schritt[]}. All functions return a new object. Pure.

/** The roles; name/aufgabe = i18n keys, auftrag = instruction for the model (German, like the other prompts of the app). */
export const ROLLEN = Object.freeze([
  Object.freeze({ key: "pruefer", name: "Prüfer", aufgabe: "sucht Lücken und Widersprüche in den Projektdaten",
    auftrag: "Du bist Prüfer in einem Architekturbüro. Suche in den Projektdaten Lücken, Widersprüche und überfällige Punkte. Nenne nur, was die Daten belegen." }),
  Object.freeze({ key: "kostenplaner", name: "Kostenplaner", aufgabe: "ordnet die Punkte nach Kostenfolgen",
    auftrag: "Du bist Kostenplaner (DIN 276). Bewerte die übergebenen Punkte nach ihren Kostenfolgen. Rechne nur mit Zahlen aus den Projektdaten und sage, wo eine Zahl fehlt." }),
  Object.freeze({ key: "planer", name: "Planer", aufgabe: "macht daraus nächste Schritte",
    auftrag: "Du bist Objektplaner (HOAI). Leite aus den übergebenen Ergebnissen die nächsten Schritte ab, in sinnvoller Reihenfolge und passend zur Leistungsphase." }),
  Object.freeze({ key: "gutachter", name: "Gegenleser", aufgabe: "prüft die Ergebnisse der anderen gegen die Daten",
    auftrag: "Du liest gegen. Prüfe die Ergebnisse der anderen Rollen gegen die Projektdaten. Nenne jede Aussage, die die Daten nicht belegen, und schlage nur vor, was danach bestehen bleibt." }),
]);

/** [ASSUMED] Most proposals taken from one answer — more is noise for the person who decides. */
export const MAX_VORSCHLAEGE = 8;

export const ANTWORT_SCHEMA = Object.freeze({
  type: "object",
  properties: {
    ergebnis: { type: "string", description: "Ergebnis der Rolle in höchstens 120 Wörtern" },
    vorschlaege: { type: "array", items: { type: "object", properties: {
      titel: { type: "string", description: "eine konkrete Aufgabe, höchstens 12 Wörter" },
      begruendung: { type: "string", description: "womit die Projektdaten das belegen" },
      prioritaet: { type: "string", enum: ["hoch", "mittel", "niedrig"] },
    } } },
  },
  required: ["ergebnis", "vorschlaege"],
});

/**
 * @typedef {{titel: string, begruendung: string, prioritaet: 'hoch'|'mittel'|'niedrig', entscheidung: null|'uebernommen'|'verworfen'}} Vorschlag
 * @typedef {{start: string, dauer_ms: number, zeichen: number, ok: boolean, fehler: string|null}} Aufruf  zeichen = characters of role order + handed-over results
 * @typedef {'offen'|'laeuft'|'wartet'|'freigegeben'|'fehler'} Status
 * @typedef {{rolle: string, status: Status, ergebnis: string, vorschlaege: Vorschlag[], aufrufe: Aufruf[]}} Schritt
 * @typedef {{name: string, begonnen: string, schritte: Schritt[]}} Ablauf
 */

/** @param {string} key */
export const rolleVon = (key) => ROLLEN.find((r) => r.key === key) || null;

/**
 * @param {string} name @param {string[]} rollen role keys in order @param {string} jetzt ISO time
 * @returns {Ablauf}
 * @throws {Error} without roles or with an unknown one
 */
export function neuerAblauf(name, rollen, jetzt) {
  if (!rollen.length || rollen.some((r) => !rolleVon(r))) throw new Error("Der Ablauf braucht mindestens eine bekannte Rolle.");
  return { name: name.trim() || "Ablauf", begonnen: jetzt, schritte: rollen.map((rolle) => ({ rolle, status: "offen", ergebnis: "", vorschlaege: [], aufrufe: [] })) };
}

/**
 * Why a role may not run for this project; checked before a flow is stored and again before every role, on a freshly read record. The server
 * holds the same line for NDA projects (llmKontext.js), this one says it before anything is started.
 * @param {{nda?: boolean}|null|undefined} projekt the stored project; missing = unknown, and unknown is not "no NDA"
 * @param {boolean} nurLokal the setting "Nur lokale KI" is confirmed as on
 * @returns {string|null} i18n key, null = may run
 */
export function sperrGrund(projekt, nurLokal) {
  if (!projekt) return "Das Projekt konnte nicht gelesen werden – der Ablauf startet nicht, solange unklar ist, ob es ein NDA-Projekt ist.";
  return projekt.nda === true && !nurLokal ? "NDA-Projekt: Der Ablauf läuft nur mit eingeschalteter Einstellung „Nur lokale KI“." : null;
}

/** Index of the step that may run now (first one not handed over, all before it are); -1 = finished or waiting for the person or running. @param {Ablauf} a */
export function naechsterSchritt(a) {
  const i = a.schritte.findIndex((s) => s.status !== "freigegeben");
  return i >= 0 && ["offen", "fehler"].includes(a.schritte[i].status) ? i : -1;
}

/** @param {Ablauf} a @param {number} i @param {Partial<Schritt>} patch @returns {Ablauf} */
const mit = (a, i, patch) => ({ ...a, schritte: a.schritte.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

/**
 * What the role gets: its order and the results handed over so far. Rejected proposals are named as rejected, so no role brings them again.
 * @param {Ablauf} a @param {number} i
 * @returns {{prompt: string, daten: Array<{quelle: string, text: string}>, zeichen: number}}
 */
export function auftragFuer(a, i) {
  const r = rolleVon(a.schritte[i].rolle);
  if (!r) throw new Error(`Unbekannte Rolle: ${a.schritte[i].rolle}`);
  const prompt = `${r.auftrag} Du änderst nichts selbst, du machst Vorschläge; ein Mensch entscheidet. Antworte auf Deutsch, höchstens ${MAX_VORSCHLAEGE} Vorschläge.`;
  const daten = a.schritte.slice(0, i).map((s) => ({
    quelle: `Ergebnis ${rolleVon(s.rolle)?.name ?? s.rolle}`,
    text: [s.ergebnis, ...s.vorschlaege.map((v) => `- ${v.titel} (${v.prioritaet}${v.entscheidung ? `, vom Menschen ${v.entscheidung === "verworfen" ? "verworfen" : "übernommen"}` : ""}): ${v.begruendung}`)].join("\n"),
  }));
  return { prompt, daten, zeichen: prompt.length + daten.reduce((n, d) => n + d.text.length, 0) };
}

/** @param {Ablauf} a @param {number} i @returns {Ablauf} */
export const schrittStarten = (a, i) => {
  if (naechsterSchritt(a) !== i) throw new Error("Dieser Schritt ist noch nicht an der Reihe.");
  return mit(a, i, { status: "laeuft" });
};

/**
 * The model's answer in the stored form.
 * @param {any} roh object or JSON string
 * @returns {{ergebnis: string, vorschlaege: Vorschlag[]}}
 * @throws {Error} for an empty answer (that is also what the server gives without a connected model)
 */
export function antwortLesen(roh) {
  let o = roh;
  if (typeof roh === "string") { try { o = JSON.parse(roh); } catch { o = { ergebnis: roh }; } }
  const ergebnis = String(o?.ergebnis ?? "").trim();
  if (!ergebnis) throw new Error("Keine Antwort vom Modell – unter „Verbindungen“ ein Sprachmodell einrichten oder prüfen.");
  const vorschlaege = (Array.isArray(o.vorschlaege) ? o.vorschlaege : []).filter((/** @type {any} */ v) => String(v?.titel ?? "").trim()).slice(0, MAX_VORSCHLAEGE)
    .map((/** @type {any} */ v) => ({ titel: String(v.titel).trim(), begruendung: String(v.begruendung ?? "").trim(), prioritaet: ["hoch", "mittel", "niedrig"].includes(v.prioritaet) ? v.prioritaet : "mittel", entscheidung: null }));
  return { ergebnis, vorschlaege };
}

/** @param {Ablauf} a @param {number} i @param {{ergebnis: string, vorschlaege: Vorschlag[]}} antwort @param {{start: string, dauer_ms: number, zeichen: number}} ruf @returns {Ablauf} */
export const schrittFertig = (a, i, antwort, ruf) => mit(a, i, { ...antwort, status: "wartet", aufrufe: [...a.schritte[i].aufrufe, { ...ruf, ok: true, fehler: null }] });

/** @param {Ablauf} a @param {number} i @param {string} fehler @param {{start: string, dauer_ms: number, zeichen: number}} ruf @returns {Ablauf} */
export const schrittFehler = (a, i, fehler, ruf) => mit(a, i, { status: "fehler", aufrufe: [...a.schritte[i].aufrufe, { ...ruf, ok: false, fehler }] });

/** The person hands the result over to the next role. @param {Ablauf} a @param {number} i @returns {Ablauf} */
export const uebergeben = (a, i) => (a.schritte[i].status === "wartet" ? mit(a, i, { status: "freigegeben" }) : a);

/** The person has the role answer again; the old answer goes, its call stays in the log. @param {Ablauf} a @param {number} i @returns {Ablauf} */
export const wiederholen = (a, i) => (a.schritte[i].status === "wartet" && a.schritte[i].vorschlaege.every((v) => v.entscheidung !== "uebernommen")
  ? mit(a, i, { status: "offen", ergebnis: "", vorschlaege: [] }) : a);

/** @param {Ablauf} a @param {number} i @param {number} k proposal @param {'uebernommen'|'verworfen'} entscheidung @returns {Ablauf} */
export const entscheiden = (a, i, k, entscheidung) => mit(a, i, { vorschlaege: a.schritte[i].vorschlaege.map((v, n) => (n === k && !v.entscheidung ? { ...v, entscheidung } : v)) });

/**
 * The list of flows after a change of one of them: opening a flow from the list must show the state last worked on, because every save
 * writes all steps back. A flow not in the list yet comes first (newest on top).
 * @template {Ablauf & {id: string}} T
 * @param {T[]} liste @param {T} a @returns {T[]}
 */
export const inListe = (liste, a) => (liste.some((x) => x.id === a.id) ? liste.map((x) => (x.id === a.id ? a : x)) : [a, ...liste]);

/** A stored flow after a reload: a call that was running is gone, so its step can be started again. @param {any} roh @returns {Ablauf} */
export const ablaufLesen = (roh) => ({ name: String(roh?.name ?? ""), begonnen: String(roh?.begonnen ?? ""),
  schritte: (Array.isArray(roh?.schritte) ? roh.schritte : []).map((/** @type {Schritt} */ s) => (s.status === "laeuft" ? { ...s, status: /** @type {Status} */ ("offen") } : s)) });
