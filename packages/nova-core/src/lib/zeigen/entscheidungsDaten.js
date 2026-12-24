// entscheidungsDaten.js — example pairs "proposal → decision of the person" from the change log (Plan 2030 C2): the material to tune a local
// model on the office's own decisions and to measure any model against them. Written as a JSON-Lines file on the person's click; nothing is
// sent anywhere, and the file says so in its first line.
//
// What counts as a decision (AenderungsSchritt, verlauf/schrittVerlauf.js): released in the review workplace → "freigegeben"; reversed and
// then done differently on the same element and property → "korrigiert", with the later value; reversed → "abgelehnt". A step that is only
// confirmed but not reviewed yet is no decision and stays out.
//
// Privacy: NDA projects and projects no longer known stay out; no author, device, project id or time; element GUIDs become b1, b2, …. Texts
// are written by a positive list only: values with a fixed range (status, cost group, fire rating …) after their own check. Everything a
// person can type freely — the sentence of the command, notes, room names, remarks, materials, own IFC properties — becomes "[Freitext]":
// a list of known names never catches the ones nobody has stored.
//
// In:  change steps, projects. Out: entscheidungsPaare(), alsJsonl(). Pure.
import { eigenschaftFeld, herkunftQuellen } from "./aenderungen.js";
import { ANLEGEN_OBJEKTE, DIN_ANSCHLAEGE, WANDARTEN } from "./anlegen.js";
import { schrittStatus } from "./aenderungsProtokoll.js";
import { schritteOrdnen } from "../verlauf/schrittVerlauf.js";

/** Format name and version in the head line of the file. */
export const DATENSATZ_FORMAT = "bit-entscheidungen/1";
/** [ASSUMED] Share of the pairs held back for measuring (evaluation set), the usual 20 %. */
export const PRUEF_ANTEIL = 0.2;
/** Stands for every text that is not on the positive list. */
const FREITEXT = "[Freitext]";
/** Properties with a fixed range of values; their `parse` (aenderungen.js) throws for anything else. */
const FESTE_WERTE = Object.freeze(["status", "kg", "gewerk_lb", "bauteil_typ", "tragend", "feuerwiderstand"]);

/**
 * Value of a property as it may be written: normalised by the property's own check, else the placeholder. Empty stays empty.
 * @param {any} name property name in any accepted spelling @param {any} wert @returns {any}
 */
function festerWert(name, wert) {
  if (wert === null || wert === undefined || wert === "") return wert ?? null;
  const def = eigenschaftFeld(name);
  if (!def || !FESTE_WERTE.includes(def.feld)) return FREITEXT;
  try { return def.parse(wert); } catch { return FREITEXT; }
}

/** Texts of the other parameters (commands "anlegen", "teilen", "transformieren") that come from a fixed list. @type {Record<string, (v: string) => any>} */
const FESTE_TEXTE = {
  objekt: (v) => (v in ANLEGEN_OBJEKTE ? v : FREITEXT),
  wandart: (v) => (v in WANDARTEN ? v : FREITEXT),
  din_anschlag: (v) => (DIN_ANSCHLAEGE.includes(v) ? v : FREITEXT),
  feuerwiderstand: (v) => festerWert("feuerwiderstand", v),
};

/**
 * @typedef {{eingabe: {befehl: string|null, bauteil: string|null, vorher: any, pruefung: string|null}, vorschlag: {art: string, params: any},
 *   entscheidung: 'freigegeben'|'abgelehnt'|'korrigiert', korrektur: any, herkunft: string[], satz: 'lernen'|'pruefen'}} Paar
 */

/** FNV-1a over the text, 0..1 — stable, so a pair stays in its set across exports. @param {string} t */
function anteilVon(t) {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) / 0x100000000;
}

/**
 * @param {any[]} schritte change steps of any projects
 * @param {{projekte?: any[]}} [opt]
 * @returns {{paare: Paar[], ohneEntscheidung: number, gesperrt: number}} gesperrt = steps of NDA or unknown projects
 */
export function entscheidungsPaare(schritte, opt = {}) {
  const projekte = new Map((opt.projekte || []).map((p) => [p.id, p]));
  /** @type {Map<string, string>} */
  const kennungen = new Map();
  const maske = (/** @type {any} */ v, feld = "") => {
    if (Array.isArray(v)) return v.map((x) => maske(x, feld));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maske(x, k)]));
    if (typeof v !== "string") return v;
    if (/guid/i.test(feld)) { if (!kennungen.has(v)) kennungen.set(v, `b${kennungen.size + 1}`); return kennungen.get(v); }
    return Object.hasOwn(FESTE_TEXTE, feld) ? FESTE_TEXTE[feld](v) : FREITEXT;
  };
  /** @param {any} params @returns {any} {pset?, name, wert} of a property: the known names stay, a free property name or set does not */
  const maskeParams = (params) => {
    const m = maske(params ?? {});
    if (params?.name === undefined) return m;
    return { ...m, name: eigenschaftFeld(params.name) ? params.name : FREITEXT, ...("wert" in m ? { wert: festerWert(params.name, params.wert) } : {}),
      ...(params.pset && /^Pset_[A-Z][A-Za-z]*Common$/.test(params.pset) ? { pset: params.pset } : {}) };
  };

  const geordnet = schritteOrdnen(schritte);
  /** @type {Paar[]} */
  const paare = [];
  let ohneEntscheidung = 0, gesperrt = 0;
  geordnet.forEach((s, i) => {
    const p = projekte.get(s.project_id);
    if (!p || p.nda === true) { gesperrt++; return; }
    const status = schrittStatus(s);
    if (status === "ungeprueft") { ohneEntscheidung++; return; }
    const guid = s.ziel?.guid ?? null;
    const gleich = (/** @type {any} */ x) => x.project_id === s.project_id && guid && x.ziel?.guid === guid && x.art === s.art && (x.params?.name ?? null) === (s.params?.name ?? null);
    // The correction is the next step on the same element and property, made after the reversal and itself still valid.
    const ersatz = status === "zurueckgenommen"
      ? geordnet.slice(i + 1).find((x) => gleich(x) && !x.zurueckgenommen && String(x.zeit) >= String(s.zurueckgenommen?.zeit ?? "") && JSON.stringify(x.params) !== JSON.stringify(s.params)) : null;
    paare.push({
      eingabe: { befehl: s.befehl_text ? FREITEXT : null, bauteil: s.ziel?.klasse ?? null, vorher: festerWert(s.params?.name, s.vorher?.wert), pruefung: s.pruefung?.stufe ?? null },
      vorschlag: { art: String(s.art ?? ""), params: maskeParams(s.params) },
      entscheidung: status === "freigegeben" ? "freigegeben" : ersatz ? "korrigiert" : "abgelehnt",
      korrektur: ersatz ? maskeParams(ersatz.params) : null,
      herkunft: herkunftQuellen(s),
      // By element, not by step: a proposal and its correction never end up in different sets.
      satz: anteilVon(`${s.project_id}|${guid ?? s.vorschlag_id}`) < PRUEF_ANTEIL ? "pruefen" : "lernen",
    });
  });
  return { paare, ohneEntscheidung, gesperrt };
}

/**
 * The file: head line, then one pair per line.
 * @param {Paar[]} paare @param {string} datum ISO day
 * @returns {string}
 */
export function alsJsonl(paare, datum) {
  const kopf = { format: DATENSATZ_FORMAT, datum, anzahl: paare.length, nutzung: "Nur lokal verwenden: nicht an Cloud-Anbieter weitergeben." };
  return [kopf, ...paare].map((z) => JSON.stringify(z)).join("\n") + "\n";
}
