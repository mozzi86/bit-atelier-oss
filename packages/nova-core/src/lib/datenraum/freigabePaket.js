// freigabePaket.js — releases ONE data set (model state, check report, bill of quantities) to a partner with terms of use (Plan 2030 C3).
//
// RESEARCH PROTOTYPE. It describes the data set the way data spaces do — DCAT 3 for the catalogue entry, ODRL 2.2 for the terms (the two W3C
// vocabularies the Dataspace Protocol of IDSA/Eclipse EDC exchanges) — but has no connector: no contract negotiation, no identity, no transfer.
// The result is a file the person hands over on their own. A connector client would be a new dependency and needs a decision (Plan § 6).
//
// Limits, said to the user as well: the terms bind by agreement, not technically; the SHA-256 shows that the content was changed after the
// release, not who made the file; a withdrawal is only noted here, a copy already handed over stays where it is.
//
// In:  the records, the choices of the person. Out: FREIGABE_ARTEN, NUTZUNGSZWECKE, inhaltAus, paketBauen, paketPruefen. Pure (Web Crypto).

/** Kinds of a release; label = i18n key. */
export const FREIGABE_ARTEN = Object.freeze([
  Object.freeze({ key: "modellstand", label: "Modellstand" }),
  Object.freeze({ key: "pruefbericht", label: "Prüfbericht" }),
  Object.freeze({ key: "lv", label: "Leistungsverzeichnis" }),
]);

/** Purposes the partner may use the data for; label = i18n key. */
export const NUTZUNGSZWECKE = Object.freeze([
  Object.freeze({ key: "planung", label: "Planung dieses Projekts" }),
  Object.freeze({ key: "angebot", label: "Angebot für dieses Projekt" }),
  Object.freeze({ key: "forschung", label: "Forschung und Lehre" }),
]);

export const PAKET_FORMAT = "bit-datenfreigabe/1";
/** Own terms next to ODRL and DCAT (kind and purpose keys, checksum). */
const BIT = "urn:bit-atelier:datenraum:";

/** Fields of the building model that leave the office: geometry and build-ups. Everything else (delivery plan, clashes, exposé, …) stays. */
const MODELL_FELDER = Object.freeze(["unit", "footprintM", "storeys", "untergeschosse", "storeyHeight", "geschosse", "achseM", "parapet", "dachform", "dachneigung", "gauben", "vordaecher",
  "envComposite", "envThickness", "envOpenings", "huelle_bezug", "huelle_decke_dicke_m", "huelle_decke_bezug", "autoFenster", "entranceCfg",
  "customWalls", "customColumns", "customWindows", "customZones", "customSlabs", "customRoofs", "customStairs", "aufbauten_layer", "gelaende_layer"]);
const LV_FELDER = Object.freeze(["oz", "trade", "title", "short_text", "long_text", "quantity", "unit", "din276"]);
const LV_PREISE = Object.freeze(["unit_price", "ust_satz"]);

const nur = (/** @type {any} */ r, /** @type {readonly string[]} */ felder) => Object.fromEntries(felder.filter((f) => r?.[f] !== undefined && r[f] !== null).map((f) => [f, r[f]]));

/**
 * The content of a release, reduced to the allowed fields.
 * @param {string} art key of FREIGABE_ARTEN
 * @param {{modell?: any, lauf?: any, positionen?: any[]}} daten lauf = PruefLauf record with its findings
 * @param {{mitPreisen?: boolean}} [opt] mitPreisen: unit prices of the LV (default: no)
 * @returns {any|null} null when there is nothing to release
 */
export function inhaltAus(art, daten, opt = {}) {
  if (art === "modellstand") {
    const m = nur(daten.modell, MODELL_FELDER);
    return Object.keys(m).some((k) => k === "footprintM" || k.startsWith("custom")) ? m : null;
  }
  if (art === "pruefbericht") return daten.lauf ? nur(daten.lauf, ["datum", "modell", "regelsatz", "kennzahlen", "befunde"]) : null;
  if (art === "lv") {
    const l = (daten.positionen || []).map((p) => nur(p, opt.mitPreisen ? [...LV_FELDER, ...LV_PREISE] : LV_FELDER));
    return l.length ? l : null;
  }
  return null;
}

/** @param {any} inhalt @returns {Promise<string>} SHA-256 (hex) of the content as compact JSON */
async function pruefsumme(inhalt) {
  const b = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(inhalt)));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Builds the package.
 * @param {{art: string, inhalt: any, projekt: {name?: string, nda?: boolean}, anbieter: string, empfaenger: string, id: string, jetzt: string,
 *   bedingungen: {zweck: string, bis: string, weitergabe: boolean, bearbeiten: boolean}}} o  jetzt = ISO time; bis = ISO day (last day of use)
 * @returns {Promise<any>} JSON-LD object
 * @throws {Error} plain German text when a rule forbids the release
 */
export async function paketBauen(o) {
  const b = o.bedingungen;
  if (o.projekt?.nda === true) throw new Error("NDA-Projekte werden nicht freigegeben.");
  if (o.inhalt === null || o.inhalt === undefined) throw new Error("Für diese Art gibt es im Projekt noch keine Daten.");
  if (!String(o.empfaenger || "").trim()) throw new Error("Empfänger fehlt.");
  if (!String(o.anbieter || "").trim()) throw new Error("Der Büroname fehlt – in den Einstellungen unter Büro eintragen.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.bis) || b.bis < o.jetzt.slice(0, 10)) throw new Error("Das Ende der Nutzung muss heute oder später liegen.");
  const art = FREIGABE_ARTEN.find((a) => a.key === o.art), zweck = NUTZUNGSZWECKE.find((z) => z.key === b.zweck);
  if (!art || !zweck) throw new Error("Art oder Zweck der Freigabe ist unbekannt.");
  const inhalt = JSON.parse(JSON.stringify(o.inhalt)); // the exact form the file holds (no undefined, no dates)
  const uid = `urn:uuid:${o.id}`;
  const regel = (/** @type {string} */ action, /** @type {any} */ mehr = {}) => ({ target: uid, action, ...mehr });
  return {
    "@context": { dcat: "http://www.w3.org/ns/dcat#", dct: "http://purl.org/dc/terms/", odrl: "http://www.w3.org/ns/odrl/2/", bit: BIT },
    format: PAKET_FORMAT,
    "@id": uid,
    "@type": "dcat:Dataset",
    "dct:title": `${art.label} – ${String(o.projekt?.name || "").trim()}`,
    "dct:publisher": String(o.anbieter).trim(),
    "dct:issued": o.jetzt,
    "bit:art": o.art,
    "bit:sha256": await pruefsumme(inhalt),
    "odrl:hasPolicy": {
      "@context": "http://www.w3.org/ns/odrl.jsonld",
      "@type": "Agreement",
      uid: `${uid}#bedingungen`,
      assigner: String(o.anbieter).trim(),
      assignee: String(o.empfaenger).trim(),
      permission: [regel("use", { constraint: [
        { leftOperand: "purpose", operator: "eq", rightOperand: `${BIT}${b.zweck}` },
        { leftOperand: "dateTime", operator: "lteq", rightOperand: { "@value": b.bis, "@type": "xsd:date" } },
      ] }), ...(b.bearbeiten ? [regel("modify")] : []), ...(b.weitergabe ? [regel("distribute")] : [])],
      prohibition: [...(b.bearbeiten ? [] : [regel("modify")]), ...(b.weitergabe ? [] : [regel("distribute")])],
    },
    inhalt,
  };
}

/**
 * Checks a received package.
 * @param {any} paket parsed JSON @param {string} heute ISO day
 * @returns {Promise<{titel: string, anbieter: string, empfaenger: string, zweck: string, bis: string, bearbeiten: boolean, weitergabe: boolean,
 *   pruefung: Array<{key: 'inhalt'|'frist', stufe: 'pass'|'warn'}>}>}
 * @throws {Error} when the file is no such package
 */
export async function paketPruefen(paket, heute) {
  const p = paket?.["odrl:hasPolicy"];
  if (paket?.format !== PAKET_FORMAT || !p || paket.inhalt === undefined) throw new Error("Die Datei ist kein Freigabepaket von BIT-Atelier.");
  const liste = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
  const erlaubt = (/** @type {string} */ a) => liste(p.permission).some((r) => r?.action === a) && !liste(p.prohibition).some((r) => r?.action === a);
  const bed = liste(liste(p.permission).find((r) => r?.action === "use")?.constraint);
  const wert = (/** @type {string} */ l) => { const r = bed.find((c) => c?.leftOperand === l)?.rightOperand; return String(r?.["@value"] ?? r ?? ""); };
  const bis = wert("dateTime").slice(0, 10);
  return {
    titel: String(paket["dct:title"] || ""), anbieter: String(p.assigner || ""), empfaenger: String(p.assignee || ""),
    zweck: wert("purpose").replace(BIT, ""), bis, bearbeiten: erlaubt("modify"), weitergabe: erlaubt("distribute"),
    pruefung: [
      { key: "inhalt", stufe: (await pruefsumme(paket.inhalt)) === paket["bit:sha256"] ? "pass" : "warn" },
      { key: "frist", stufe: bis && bis >= heute ? "pass" : "warn" },
    ],
  };
}
