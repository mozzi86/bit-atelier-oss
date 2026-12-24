// Tick-off state of the clash check structure ↔ building services (10x plan V8, 13.12.2026). The findings themselves are
// derived every time from the model (@designer/lib/kollisionTragwerkTga.js) and never stored; only what the planner decided
// about a finding is stored, keyed by the finding's stable `schluessel` ("<kanteId>|<gegen>|<gegenId>"):
//
//   kollision_layer = { status: { "<schluessel>": { stand: "erledigt"|"akzeptiert", notiz?: string, am: ISO date } } }
//
// "offen" is the absence of an entry (a finding nobody touched is open). A note on an open finding keeps the entry with
// stand "offen". A key whose finding is gone (line rerouted, column moved) stays stored and is reported as `verwaist`, so a
// reroute that brings the clash back shows the old decision again instead of losing it.
//
// Exports: the stored layer hardened (kollisionLayerNormal), status changes, the keys drawn as done on the plan sheet
// (erledigteSchluessel → kollisionenAuf(..., {erledigt})), BCF 2.1 topics with deterministic guids, a minutes draft
// (entity MeetingMinutes, item shape of src/lib/protokoll/protokoll.js) and a CSV table model (@core/lib/tabellenExport).
// The sentence of a finding comes in as `satz` (kollisionSatz of the core module), so this file has no dependency on it.
// Pure, no React.

import { crc32, newTopicGuid } from "@ifc/lib/bcf";
import { elevationOf, geschosshoehe } from "@core/lib/bauteil/hoehen.js";

/** Stored states; "offen" only appears with a note. */
export const KOLLISION_STAENDE = Object.freeze(["offen", "erledigt", "akzeptiert"]);

/** Empty layer (start value of useFachlayer). */
export const KOLLISION_LAYER_DEFAULT = Object.freeze({ status: Object.freeze({}) });

/** Title of the minutes series the export writes into. */
export const KOLLISION_PROTOKOLL_TITEL = "Kollisionsabstimmung Tragwerk / TGA";

const NOTIZ_MAX = 500;

/** @typedef {{stand: "offen"|"erledigt"|"akzeptiert", notiz?: string, am: string, durchbruch_nr?: string, befund?: {titel: string, box: {x0: number, z0: number, x1: number, z1: number}, level: number}}} KollisionStatus */
/** @typedef {{status: Record<string, KollisionStatus>}} KollisionLayer */
/** @typedef {{schluessel: string, nr: number, art: string, gegen: string, gegenId: string, kanteId: string, gewerk: string, dn: number|null, level: number, hoehe_m?: number|null, box: {x0: number, z0: number, x1: number, z1: number}}} Kollision */

/**
 * The stored blob in a safe shape: unknown states, empty keys and non-object entries are dropped, notes are cut to 500
 * characters, an "offen" entry without a note is dropped. Other top-level fields (v, updatedAt) stay.
 * @param {any} roh stored kollision_layer
 * @returns {KollisionLayer}
 */
export function kollisionLayerNormal(roh) {
  const basis = roh && typeof roh === "object" && !Array.isArray(roh) ? roh : {};
  const ein = basis.status && typeof basis.status === "object" && !Array.isArray(basis.status) ? basis.status : {};
  /** @type {Record<string, KollisionStatus>} */
  const status = {};
  for (const [k, e] of Object.entries(ein)) {
    if (!k || !e || typeof e !== "object" || !KOLLISION_STAENDE.includes(e.stand)) continue;
    const notiz = typeof e.notiz === "string" ? e.notiz.slice(0, NOTIZ_MAX) : "";
    if (e.stand === "offen" && !notiz.trim()) continue;
    const dnr = typeof e.durchbruch_nr === "string" && e.durchbruch_nr ? { durchbruch_nr: e.durchbruch_nr } : {};
    const befund = e.befund && typeof e.befund.titel === "string" && e.befund.box ? { befund: e.befund } : {};
    status[k] = { stand: e.stand, ...(notiz ? { notiz } : {}), am: typeof e.am === "string" ? e.am : "", ...dnr, ...befund };
  }
  return { ...basis, status };
}

/**
 * State of one finding ("offen" when nothing is stored).
 * @param {any} layer @param {string} schluessel
 * @returns {"offen"|"erledigt"|"akzeptiert"}
 */
export function standVon(layer, schluessel) {
  return kollisionLayerNormal(layer).status[schluessel]?.stand || "offen";
}

/**
 * New layer with the state (and optionally the note) of one finding changed. The input is not touched.
 * @param {any} layer
 * @param {string} schluessel
 * @param {{stand?: "offen"|"erledigt"|"akzeptiert", notiz?: string, jetzt?: Date}} aenderung stand and/or notiz; missing = keep
 * @returns {KollisionLayer}
 */
export function statusSetzen(layer, schluessel, { stand, notiz, jetzt = new Date() } = {}) {
  const l = kollisionLayerNormal(layer);
  if (!schluessel) return l;
  if (stand !== undefined && !KOLLISION_STAENDE.includes(stand)) throw new Error(`Unbekannter Stand "${stand}"`);
  const alt = l.status[schluessel];
  const neuStand = stand ?? alt?.stand ?? "offen";
  const neuNotiz = (notiz !== undefined ? String(notiz) : alt?.notiz || "").slice(0, NOTIZ_MAX);
  const status = { ...l.status };
  if (neuStand === "offen" && !neuNotiz.trim()) delete status[schluessel];
  else status[schluessel] = { stand: neuStand, ...(neuNotiz ? { notiz: neuNotiz } : {}), am: jetzt.toISOString().slice(0, 10),
    ...(alt?.durchbruch_nr ? { durchbruch_nr: alt.durchbruch_nr } : {}), ...(alt?.befund ? { befund: alt.befund } : {}) };
  return { ...l, status };
}

/**
 * Marks a finding as solved by a proposal and keeps what BCF needs: after the change the finding is gone from the model, so its
 * sentence, box and storey are stored with the decision and still exported as a resolved topic.
 * @param {any} layer @param {Kollision} f @param {{satz: string, loesung: string, jetzt?: Date}} opt
 * @returns {KollisionLayer}
 */
export function loesungVermerken(layer, f, { satz, loesung, jetzt = new Date() }) {
  const l = statusSetzen(layer, f.schluessel, { stand: "erledigt", notiz: loesung, jetzt });
  const befund = { titel: satz, box: f.box, level: f.level };
  return { ...l, status: { ...l.status, [f.schluessel]: { ...l.status[f.schluessel], befund } } };
}

/**
 * Keys drawn as done on the plan sheet (dashed box + tick): "erledigt" and "akzeptiert".
 * @param {any} layer
 * @returns {string[]}
 */
export function erledigteSchluessel(layer) {
  return Object.entries(kollisionLayerNormal(layer).status).filter(([, e]) => e.stand !== "offen").map(([k]) => k);
}

/**
 * Counts per state of the CURRENT findings, plus the stored keys without a finding.
 * @param {Kollision[]} befunde @param {any} layer
 * @returns {{gesamt: number, offen: number, erledigt: number, akzeptiert: number, verwaist: string[]}}
 */
export function kollisionZaehlung(befunde, layer) {
  const l = kollisionLayerNormal(layer);
  const liste = Array.isArray(befunde) ? befunde : [];
  const z = { gesamt: liste.length, offen: 0, erledigt: 0, akzeptiert: 0 };
  for (const f of liste) z[l.status[f.schluessel]?.stand || "offen"] += 1;
  const da = new Set(liste.map((f) => f.schluessel));
  return { ...z, verwaist: Object.keys(l.status).filter((k) => !da.has(k)) };
}

/**
 * Deterministic UUID of a finding key, so a second export updates the same BCF topics instead of adding new ones.
 * @param {string} schluessel
 * @returns {string} lowercase UUID v4 form
 */
export function topicGuidAus(schluessel) {
  let s = crc32(`kollision:${schluessel}`) || 1;
  const b = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    b[i] = (s >>> 16) & 0xff;
  }
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const BCF_STATUS = { offen: "Open", erledigt: "Resolved", akzeptiert: "Closed" };

/**
 * BCF 2.1 topics (input of buildBcfZip in @ifc/lib/bcf.js), one per finding. Status: offen → Open, erledigt → Resolved,
 * akzeptiert → Closed; the note becomes a comment. Camera above the box centre looking down [ASSUMED 10 m above the storey
 * floor]; the floor elevation comes from the storey source of the project (one height or the storey table).
 * @param {Kollision[]} befunde
 * @param {any} layer
 * @param {{satz: (f: Kollision) => string, geschosse?: import("@core/lib/bauteil/hoehen.js").Geschosse, autor?: string}} opt
 * @returns {Array<object>}
 */
export function kollisionenAlsBcfTopics(befunde, layer, { satz, geschosse, autor = "" } = /** @type {any} */ ({})) {
  const l = kollisionLayerNormal(layer);
  const aktuell = Array.isArray(befunde) ? befunde : [];
  const da = new Set(aktuell.map((f) => f.schluessel));
  // solved by a proposal: gone from the model, still reported back as resolved
  const geloest = Object.entries(l.status).filter(([k, e]) => e.befund && !da.has(k)).map(([k, e]) => {
    const b = /** @type {any} */ (e).befund;
    return /** @type {any} */ ({ schluessel: k, box: b.box, level: b.level, titel: b.titel });
  });
  return [...aktuell, ...geloest].map((f) => {
    const e = l.status[f.schluessel];
    const stand = e?.stand || "offen";
    const cx = (f.box.x0 + f.box.x1) / 2, cz = (f.box.z0 + f.box.z1) / 2, y = elevationOf(Number(f.level) || 0, geschosse);
    const guid = topicGuidAus(f.schluessel);
    return {
      guid,
      titel: f.titel || satz(f),
      beschreibung: f.titel ? `Geschoss ${f.level} · gelöst durch Lösungsvorschlag` : `${f.art} · ${f.gegen} ${f.gegenId} · Leitung ${f.kanteId} · Geschoss ${f.level} (Draufsicht, Höhen nicht geprüft)`,
      topicType: f.art === "durchbruch" ? "Issue" : "Clash",
      topicStatus: BCF_STATUS[stand],
      // IFC axes as in ifcExport.js: X = plan x, Y = plan z, Z = height; 5 m aside, because straight down has no "up" direction
      kamera: { pos: [cx, cz - 5, y + 10], ziel: [cx, cz, y] },
      kommentare: e?.notiz ? [{ text: e.notiz, datum: e.am ? `${e.am}T00:00:00Z` : "", autor }] : [],
    };
  });
}

/**
 * Minutes draft (entity MeetingMinutes, same fields as neuerEntwurf in src/lib/protokoll/protokoll.js) of the clash check:
 * every OPEN finding becomes a task for the structural engineer ("durchbruch") or the building-services planner
 * ("kollision" = reroute), every ACCEPTED finding a decision with its note; done findings stay out.
 * @param {Kollision[]} befunde
 * @param {any} layer
 * @param {{projektId: string, satz: (f: Kollision) => string, protokolle?: Array<{nummer?: number, titel?: string}>, jetzt?: Date, t?: (s: string) => string}} opt
 * @returns {object|null} null when nothing is open or accepted
 */
export function kollisionenAlsProtokoll(befunde, layer, { projektId, satz, protokolle = [], jetzt = new Date(), t = (s) => s }) {
  const l = kollisionLayerNormal(layer);
  const punkte = [];
  for (const f of Array.isArray(befunde) ? befunde : []) {
    const e = l.status[f.schluessel];
    const stand = e?.stand || "offen";
    if (stand === "erledigt") continue;
    const text = e?.notiz ? `${satz(f)} — ${e.notiz}` : satz(f);
    if (stand === "akzeptiert") punkte.push({ art: "festlegung", thema: t("Kollision akzeptiert"), text, zustaendig: "", frist: null, status: "" });
    else punkte.push({ art: "aufgabe", thema: t("Kollision Tragwerk / TGA"), text,
      zustaendig: f.art === "kollision" ? t("TGA-Planung") : t("Tragwerksplanung"), frist: null, status: "offen" });
  }
  if (!punkte.length) return null;
  const titel = KOLLISION_PROTOKOLL_TITEL;
  const reihe = (protokolle || []).filter((p) => String(p.titel || "").trim().toLowerCase() === titel.toLowerCase());
  const nummer = reihe.reduce((m, p) => Math.max(m, Number(p.nummer) || 0), 0) + 1;
  return {
    project_id: projektId, titel, nummer, datum: jetzt.toISOString().slice(0, 10), ort: "", teilnehmer: [], punkte,
    naechster_termin: "", verteiler: "", hinweis: t("Aus der Kollisionsprüfung Tragwerk / TGA (Draufsicht, Höhen nicht geprüft)."),
    fortgeschrieben_aus: null,
  };
}

/**
 * Table model for CSV/XLSX (@core/lib/tabellenExport): one row per finding with its state and note.
 * @param {Kollision[]} befunde @param {any} layer
 * @param {{satz: (f: Kollision) => string, t?: (s: string) => string}} opt
 */
export function kollisionenTabelle(befunde, layer, { satz, t = (s) => s }) {
  const l = kollisionLayerNormal(layer);
  return {
    titel: t("Kollisionen Tragwerk / TGA"),
    spalten: [
      { key: "nr", label: t("Nr."), typ: "zahl", breite: 6 }, { key: "geschoss", label: t("Geschoss"), typ: "zahl", breite: 8 },
      { key: "text", label: t("Befund"), typ: "text", breite: 70 }, { key: "stand", label: t("Status"), typ: "text", breite: 12 },
      { key: "notiz", label: t("Notiz"), typ: "text", breite: 40 }, { key: "am", label: t("Datum"), typ: "datum" },
    ],
    zeilen: (Array.isArray(befunde) ? befunde : []).map((f) => {
      const e = l.status[f.schluessel];
      return { nr: f.nr, geschoss: f.level, text: satz(f), stand: t(e?.stand || "offen"), notiz: e?.notiz || "", am: e?.am || "" };
    }),
  };
}

// ---- Accepted finding -> penetration request (Werkplanung › Durchbrüche) -------------------------------------------------

/** Discipline code (@ifc/lib/dateiname KATALOG.fachsichten) per TGA trade of the network. */
const FACHSICHT_JE_GEWERK = Object.freeze({ heizung: "GH", lueftung: "GL", trinkwasser: "GS", abwasser: "GS", elektro: "ET" });

/** Annular gap around a pipe on every side in m. [ASSUMED] 25 mm for insulation and fire stop; the structural engineer sets the final size. */
export const DURCHBRUCH_RINGSPALT_M = 0.025;

/** Cable tray opening (electrical lines carry a cross-section in mm², not a diameter) b × h in m. [ASSUMED] 200 × 100 mm. */
export const KABELTRASSE_OEFFNUNG_M = Object.freeze({ b: 0.2, h: 0.1 });

/**
 * Whether a finding can become a penetration request: only "durchbruch" findings (line through a beam or load-bearing wall);
 * a line through a column is rerouted, never penetrated.
 * @param {Kollision|null|undefined} f
 */
export function durchbruchMoeglich(f) {
  return f?.art === "durchbruch" && (f.gegen === "traeger" || f.gegen === "wand");
}

/** Next free "D-nnn" number (same rule as naechsteNr in src/lib/werkplanung/durchbrueche.js). @param {any[]} alle */
function naechsteDurchbruchNr(alle) {
  const max = (alle || []).reduce((m, d) => {
    const n = /^D-(\d+)$/.exec(String(d?.nr || ""));
    return n ? Math.max(m, Number(n[1])) : m;
  }, 0);
  return `D-${String(max + 1).padStart(3, "0")}`;
}

/**
 * Penetration record (entity Durchbruch, data contract in src/lib/werkplanung/durchbrueche.js) from one clash finding, status
 * "beantragt" so the structural engineer reviews it in Werkplanung › Durchbrüche. Position: plan x → x, plan z → y (as
 * durchbruchImWirt reads it), height z = floor elevation of the storey + line axis height; without a line height mid-storey [ASSUMED].
 * Size: round, pipe/duct DN + 2 × annular gap; electrical lines a rectangular tray opening.
 * @param {Kollision} f finding (durchbruchMoeglich must be true)
 * @param {{projektId: string|null, alle?: any[], geschosse?: import("@core/lib/bauteil/hoehen.js").Geschosse, geschoss?: string, satz?: (f: Kollision) => string, rng?: () => number}} opt
 *   alle: existing Durchbruch records (numbering); geschosse: storey source of the project (hoehen.js geschosseAus), never the height
 *   of the finding's storey alone - the elevation is the sum of the storeys below; geschoss: storey label as shown in the UI
 * @returns {Record<string, any>} record for bitApi.entities.Durchbruch.create
 */
export function durchbruchAusKollision(f, { projektId, alle = [], geschosse, geschoss = "", satz, rng = Math.random }) {
  if (!durchbruchMoeglich(f)) throw new Error("Nur Befunde an Träger oder tragender Wand werden ein Durchbruch.");
  const level = Number(f.level) || 0;
  const elektro = f.gewerk === "elektro" || !(Number(f.dn) > 0);
  const d = elektro ? null : Math.round((Number(f.dn) / 1000 + 2 * DURCHBRUCH_RINGSPALT_M) * 1000) / 1000;
  const achse = Number.isFinite(f.hoehe_m) ? Number(f.hoehe_m) : geschosshoehe(level, geschosse) / 2;
  const r3 = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
  return {
    project_id: projektId,
    nr: naechsteDurchbruchNr(alle),
    art: "durchbruch",
    form: elektro ? "rechteck" : "rund",
    x: r3((f.box.x0 + f.box.x1) / 2), y: r3((f.box.z0 + f.box.z1) / 2), z: r3(elevationOf(level, geschosse) + achse),
    b: elektro ? KABELTRASSE_OEFFNUNG_M.b : null,
    h: elektro ? KABELTRASSE_OEFFNUNG_M.h : null,
    d,
    t: null,
    bauteil_guid: "",
    bauteil_name: `${f.gegen === "traeger" ? "Träger" : "Wand"} ${f.gegenId}`,
    geschoss: String(geschoss || ""),
    gewerk: FACHSICHT_JE_GEWERK[f.gewerk] || "GD",
    feuerwiderstand: "ohne",
    abschottung: "",
    brandschott: null,
    status: "beantragt",
    pruefung: { statik: null, architekt: null },
    bcf_topic_guid: newTopicGuid(rng),
    kommentar: `${satz ? satz(f) : f.schluessel} — aus der Kollisionsprüfung (${f.schluessel})${Number.isFinite(f.hoehe_m) ? "" : ", Höhe angenommen Geschossmitte"}`,
    kollision_schluessel: f.schluessel,
  };
}

/**
 * Layer with the finding marked as handed over to the openings planning: state "akzeptiert" (the clash stays, it gets a hole)
 * and the penetration number, so the list shows the number instead of offering a second request.
 * @param {any} layer @param {string} schluessel @param {string} nr penetration number "D-nnn" @param {Date} [jetzt]
 * @returns {KollisionLayer}
 */
export function durchbruchVermerken(layer, schluessel, nr, jetzt = new Date()) {
  const l = statusSetzen(layer, schluessel, { stand: "akzeptiert", jetzt });
  return { ...l, status: { ...l.status, [schluessel]: { ...l.status[schluessel], durchbruch_nr: String(nr) } } };
}
