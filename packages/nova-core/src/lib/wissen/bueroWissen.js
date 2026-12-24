// bueroWissen.js — the office's knowledge base (Plan 2030 C1): "how did we solve this last time?" over letters, minutes, site diary,
// check findings, tickets, change orders, LV texts and the office's own standards. Full-text ranking (BM25) computed locally at the moment
// of the question — no index service, no embedding model, nothing leaves the computer. The tab "Büro-Wissen" and the MCP tool
// wissen_suchen use this one kernel.
//
// Different from src/lib/suche/datensatzSuche.js (command palette): that one finds a record by its title while typing; this one ranks
// whole texts against a question and returns the passage with its source.
//
// Rights and privacy: every source names the module right it needs (MODUL_LABELS of rechte.js), the caller passes `erlaubt`. Projects with
// the NDA marker are left out unless `mitNda` is set — the app does that for a person on this computer, the agent tool never does.
// Personnel records, contacts, recipients, signers and assignees are not read at all.
//
// In:  records per entity, projects, the question. Out: WISSEN_QUELLEN, wissensDokumente, wissenSuchen, trefferOeffnen. Pure and alias-free (Node loads it).

/** @typedef {{id: string, quelle: string, art: string, titel: string, text: string, datum: string, projekt_id: string|null, projekt: string, ziel: string, nur_titel?: boolean}} WissensDokument nur_titel = the text of the record is stored elsewhere, only its title was searched */
/** @typedef {WissensDokument & {punkte: number, auszug: string}} WissensTreffer */

const s = (/** @type {unknown} */ v) => (v == null ? "" : String(v).trim());
const satz = (/** @type {unknown[]} */ ...teile) => teile.map(s).filter(Boolean).join(". ");

/**
 * Sources: entity, German label (i18n key), module right, page, and how title and text are read.
 * @type {ReadonlyArray<{entity: string, art: string, modul: string, ziel: string, titel: (r: any) => string, text: (r: any) => string}>}
 */
export const WISSEN_QUELLEN = Object.freeze([
  { entity: "BueroWissen", art: "Bürostandard", modul: "berichte", ziel: "/Reports?tab=wissen", titel: (r) => s(r.titel), text: (r) => s(r.text) },
  { entity: "Schreiben", art: "Schreiben", modul: "schriftverkehr", ziel: "/Correspondence", titel: (r) => s(r.betreff), text: (r) => s(r.text) },
  { entity: "MeetingMinutes", art: "Protokoll", modul: "berichte", ziel: "/Reports?tab=protokolle", titel: (r) => s(r.titel),
    text: (r) => (Array.isArray(r.punkte) ? r.punkte : []).map((/** @type {any} */ p) => satz(p?.thema, p?.text)).join("\n") },
  { entity: "BautagebuchEintrag", art: "Bautagebuch", modul: "planung", ziel: "/Baustelle?tab=bautagebuch", titel: (r) => s(r.datum).slice(0, 10),
    // The work done, without the name of the firm that did it.
    text: (r) => satz(...(Array.isArray(r.firmen) ? r.firmen : []).map((/** @type {any} */ f) => f?.arbeiten), r.vorkommnisse, r.maengel, r.behinderung_text) },
  { entity: "Issue", art: "Ticket", modul: "modell", ziel: "/BimViewer", titel: (r) => s(r.title), text: (r) => s(r.description) },
  { entity: "PruefLauf", art: "Prüfbericht", modul: "modell", ziel: "/ModelCheck", titel: (r) => satz(r.modell, r.regelsatz),
    // Large runs keep their findings in the object store; the rule names then stand in `regeln` (LaufVergleichKarte.jsx), older runs have neither.
    text: (r) => [...new Set(Array.isArray(r.regeln) ? r.regeln.map(s) : (Array.isArray(r.befunde) ? r.befunde : []).map((/** @type {any} */ b) => s(b?.regel)))].filter(Boolean).join("\n") },
  { entity: "Durchbruch", art: "Durchbruch", modul: "modell", ziel: "/Werkplanung?tab=durchbrueche", titel: (r) => satz(r.nr, r.bauteil_name), text: (r) => satz(r.gewerk, r.abschottung, r.kommentar) },
  { entity: "ChangeOrder", art: "Nachtrag", modul: "finanzen", ziel: "/Finance", titel: (r) => s(r.title), text: (r) => satz(r.description, r.reason) },
  { entity: "LVPosition", art: "LV-Position", modul: "ava", ziel: "/AVA?tab=lv", titel: (r) => satz(r.oz, r.short_text || r.title), text: (r) => s(r.long_text) },
].map((q) => Object.freeze(q)));

/**
 * Turns records into searchable documents.
 * @param {Record<string, any[]>} daten records per entity name
 * @param {{projekte?: any[], erlaubt?: (modul: string, projektId: string|null) => boolean, mitNda?: boolean}} [opt]
 *   erlaubt: right of the reader per module and project (default: all); mitNda: include NDA projects (default false)
 * @returns {WissensDokument[]}
 */
export function wissensDokumente(daten, opt = {}) {
  const projekte = opt.projekte || [];
  const jeId = new Map(projekte.map((p) => [p.id, p]));
  const erlaubt = opt.erlaubt || (() => true);
  /** @type {WissensDokument[]} */
  const aus = [];
  for (const q of WISSEN_QUELLEN) {
    for (const r of daten[q.entity] || []) {
      const namensgleich = !r.project_id && r.project_name ? projekte.filter((p) => p.name === r.project_name) : [];
      const pid = r.project_id || namensgleich[0]?.id || null;
      const p = pid ? jeId.get(pid) : null;
      // A record of a project that is not visible here (deleted, no right, unknown name) stays out: its NDA state is unknown.
      if ((pid || r.project_name) && !p) continue;
      if (!opt.mitNda && (p?.nda === true || namensgleich.some((x) => x.nda === true))) continue;
      // Letters of accounting or personnel need that right, not only the one for correspondence.
      const modul = q.entity === "Schreiben" && ["buchhaltung", "personal"].includes(r.bereich) ? r.bereich : q.modul;
      if (!erlaubt(q.modul, pid) || !erlaubt(modul, pid)) continue;
      const titel = q.titel(r), text = q.text(r);
      if (!titel && !text) continue;
      if (q.entity === "BautagebuchEintrag" && !text) continue; // a day without work or incidents answers nothing
      aus.push({ id: `${q.entity}:${s(r.id)}`, quelle: q.entity, art: q.art, titel, text, datum: s(r.datum || r.festgeschrieben_am || r.submission_date || r.updated_date || r.created_date).slice(0, 10), projekt_id: pid, projekt: s(p?.name), ziel: q.ziel,
        ...(r.befunde_blob && !Array.isArray(r.regeln) ? { nur_titel: true } : {}) });
    }
  }
  return aus;
}

/**
 * Opens the page of a hit in ITS project: the project is switched first, then the page opened. The address alone is not enough, ?projekt= is
 * read only when the project list loads; it is left out of the target, setProjectId keeps the address right.
 * @param {{ziel: string, projekt_id: string|null}} d
 * @param {{projectId: string|null|undefined, setProjectId: (id: string) => void, navigate: (ziel: string) => void}} app
 */
export function trefferOeffnen(d, { projectId, setProjectId, navigate }) {
  if (d.projekt_id && d.projekt_id !== projectId) setProjectId(d.projekt_id);
  navigate(d.ziel);
}

const STOPP = new Set(("aber alle als also am an auch auf aus bei bis da damit das dass dem den der des die dies diese dieser doch du ein eine einem einen einer es fuer haben hat hatten "
  + "hatte ich ihr im in ins ist ja kann koennen man mit nach nicht noch nur ob oder ohne sich sie sind so ueber um und uns unser unsere vom von vor war waren was welche welcher wenn wer werden wie wir wird "
  + "wo wurde zu zum zur zuletzt geloest letzte letztes mal the and for how did we of to is was").split(" "));

/** @param {string} t @returns {string} lower case, umlauts spelled out */
const falten = (t) => t.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Light German stemming: one inflection ending off words of six letters and more. @param {string} w */
const stamm = (w) => (w.length > 5 ? w.replace(/(ungen|ern|em|en|er|es|e|n|s)$/, (x) => (x === "ungen" ? "ung" : "")) : w);

/** @param {string} t @returns {string[]} index words */
export const woerter = (t) => (/** @type {string[]} */ (falten(t).match(/[a-z0-9]+/g) || [])).filter((w) => w.length > 1 && !STOPP.has(w)).map(stamm);

/** BM25 parameters: the usual defaults (Robertson/Zaragoza 2009). The title counts three times. [ASSUMED] */
const K1 = 1.2, B = 0.75, TITEL_GEWICHT = 3;
/** [ASSUMED] Weight of a hit inside a compound ("Attika" in "Attikaabdichtung"); needs four letters. */
const TEILWORT = 0.5;
/** Length of the passage in characters. */
const AUSZUG = 260;

/** The passage with the most different words of the question. @param {string} text @param {string[]} frage */
function auszugAus(text, frage) {
  const glatt = text.replace(/\s+/g, " ").trim();
  if (glatt.length <= AUSZUG) return glatt;
  let beste = 0, bestePunkte = -1;
  for (let ab = 0; ab < glatt.length; ab += AUSZUG / 2) {
    const w = woerter(glatt.slice(ab, ab + AUSZUG));
    const n = frage.filter((f) => w.some((x) => x === f || (f.length >= 4 && x.includes(f)))).length;
    if (n > bestePunkte) { bestePunkte = n; beste = ab; }
  }
  const ab = beste ? glatt.indexOf(" ", beste) + 1 : 0;
  const ende = ab + AUSZUG >= glatt.length ? glatt.length : Math.max(glatt.lastIndexOf(" ", ab + AUSZUG), ab + 1);
  return `${ab ? "… " : ""}${glatt.slice(ab, ende)}${ende < glatt.length ? " …" : ""}`;
}

/**
 * Ranks the documents against a question; the newer one first when two fit equally.
 * @param {WissensDokument[]} dokumente
 * @param {string} anfrage question in words
 * @param {number} [grenze] most hits
 * @returns {WissensTreffer[]}
 */
export function wissenSuchen(dokumente, anfrage, grenze = 12) {
  const frage = [...new Set(woerter(anfrage))];
  if (!frage.length || !dokumente.length) return [];
  const index = dokumente.map((d) => {
    /** @type {Map<string, number>} */
    const tf = new Map();
    let laenge = 0;
    for (const [t, g] of /** @type {Array<[string, number]>} */ ([[d.titel, TITEL_GEWICHT], [d.text, 1]])) for (const w of woerter(t)) { tf.set(w, (tf.get(w) || 0) + g); laenge += g; }
    return { tf, laenge };
  });
  const mittel = index.reduce((x, d) => x + d.laenge, 0) / index.length || 1;
  const haeufigkeit = (/** @type {Map<string, number>} */ tf, /** @type {string} */ f) => {
    let n = tf.get(f) || 0;
    if (f.length >= 4) for (const [w, c] of tf) if (w !== f && w.includes(f)) n += TEILWORT * c;
    return n;
  };
  const punkte = new Array(index.length).fill(0);
  for (const f of frage) {
    const h = index.map((d) => haeufigkeit(d.tf, f));
    const df = h.filter((x) => x > 0).length;
    if (!df) continue;
    const idf = Math.log(1 + (index.length - df + 0.5) / (df + 0.5));
    h.forEach((x, i) => { if (x) punkte[i] += (idf * x * (K1 + 1)) / (x + K1 * (1 - B + (B * index[i].laenge) / mittel)); });
  }
  return dokumente.map((d, i) => ({ d, p: punkte[i] })).filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || b.d.datum.localeCompare(a.d.datum)).slice(0, grenze)
    .map(({ d, p }) => ({ ...d, punkte: Math.round(p * 100) / 100, auszug: auszugAus(d.text || d.titel, frage) }));
}
