// Object library (12.12.2026, user: "nicht jedes Mal Materialien und Objekte neu erfinden"): templates of the small objects a client
// asks about — cupboard, shelf, carport, fence with or without gate, wood stove, tiled stove — with the dimensions of their iso sheet (druck/isoSkizze.js)
// and an LV reference (short text, unit, cost group, net unit price). Same pattern as the component catalogue:
//   - base stock here in the repo (GRUNDBESTAND, read-only), office templates as entity `ObjektVorlage` with `scope: "buero"` and no
//     project_id (generic /entities router, like the office catalogues of catalog-seed.js);
//   - an office template never covers a base key; it names its origin in `basiert_auf`;
//   - same art + same dimensions = the same object (fingerabdruck), so a template is not stored twice; the one exception is a base
//     object with the office's own price: it stands beside the base template (finding BIB-8), one per object (vorlageSpeichern);
//   - a template is used as the `blatt` of a savings building block (kostenseite.blattFuerBaustein) via vorlageAlsBlatt().
//
// Units: all dimensions in METRES, prices in EUROS net. Prices are [ASSUMED] guide values (office value, assumption; price level 12/2026) — the
// project's own LV price wins wherever a position exists; the template price only fills an empty position.
//
// In:  office rows (ObjektVorlage records). Out: GRUNDBESTAND, OBJEKT_ARTEN, objektVorlagen(), fingerabdruck(), vorlageAlsBlatt(),
//      neueBueroVorlage(), kurztextMitMassen(), vorlageSpeichern(), vorlageSvg(). Pure; vorlageSvg imports the sheet drawers.
import { schrankBlatt, carportBlatt, zaunBlatt, ofenBlatt } from "../druck/isoSkizze.js";

/** @typedef {"schrank"|"carport"|"zaun"|"ofen"} ObjektArt */
/**
 * @typedef {object} ObjektVorlage
 * @property {string} schluessel          a–z 0–9 "-"
 * @property {number} version             ≥ 1
 * @property {ObjektArt} art              which sheet draws it
 * @property {string} titel               display name (German UI text, translated by the caller)
 * @property {Record<string, number|boolean>} parameter dimensions of the sheet in m (breite, tiefe, hoehe, laenge, stellplaetze, …)
 * @property {{kurztext: string, einheit: string, din276: string, ep_netto: number}} lv LV reference; ep_netto in euros [ASSUMED]
 * @property {"grundbestand"|"buero"} [herkunft]
 * @property {string|null} [basiert_auf]  "schluessel@version" of the template it was derived from
 * @property {string} [id]                entity id (office rows only)
 */

/** Arts with a sheet drawer. */
export const OBJEKT_ARTEN = Object.freeze(/** @type {ObjektArt[]} */ (["schrank", "carport", "zaun", "ofen"]));

/** @type {ReadonlyArray<ObjektVorlage>} */
export const GRUNDBESTAND = Object.freeze([
  { schluessel: "einbauschrank-240", version: 1, art: "schrank", titel: "Einbauschrank 2,40 m", parameter: { breite: 2.4, tiefe: 0.6, hoehe: 2.4, boeden: 5, offen: false },
    lv: { kurztext: "Einbauschrank nach Maß", einheit: "psch", din276: "371", ep_netto: 6400 } },
  { schluessel: "regal-offen-200", version: 1, art: "schrank", titel: "Regal offen 2,00 m", parameter: { breite: 2.0, tiefe: 0.4, hoehe: 2.2, boeden: 5, offen: true },
    lv: { kurztext: "Regal offen, Holzwerkstoff", einheit: "psch", din276: "371", ep_netto: 1200 } },
  { schluessel: "carport-einzel", version: 1, art: "carport", titel: "Carport einzeln", parameter: { stellplaetze: 1, breite: 3.2, tiefe: 6.0, hoehe: 2.6 },
    lv: { kurztext: "Carport Holz, Flachdach", einheit: "St", din276: "541", ep_netto: 8000 } },
  { schluessel: "carport-doppel", version: 1, art: "carport", titel: "Carport doppelt", parameter: { stellplaetze: 2, breite: 6.0, tiefe: 6.0, hoehe: 2.6 },
    lv: { kurztext: "Doppelcarport Holz, Flachdach", einheit: "St", din276: "541", ep_netto: 14000 } },
  { schluessel: "zaun-stabgitter-120", version: 1, art: "zaun", titel: "Stabgitterzaun 1,20 m", parameter: { laenge: 20, hoehe: 1.2, feldbreite: 2.5 },
    lv: { kurztext: "Doppelstabmattenzaun H 1,20 m", einheit: "m", din276: "531", ep_netto: 85 } },
  { schluessel: "zaun-stabgitter-120-tor", version: 1, art: "zaun", titel: "Stabgitterzaun 1,20 m mit Tor", parameter: { laenge: 20, hoehe: 1.2, feldbreite: 2.5, torBreite: 3.5 },
    lv: { kurztext: "Doppelstabmattenzaun H 1,20 m mit Einfahrtstor", einheit: "m", din276: "531", ep_netto: 130 } },
  { schluessel: "kaminofen", version: 1, art: "ofen", titel: "Kaminofen", parameter: { breite: 0.55, tiefe: 0.45, hoehe: 1.1, rohr: 0.6 },
    lv: { kurztext: "Kaminofen inkl. Anschluss und Abnahme", einheit: "St", din276: "421", ep_netto: 4500 } },
  { schluessel: "kachelofen", version: 1, art: "ofen", titel: "Kachelofen", parameter: { breite: 1.2, tiefe: 0.6, hoehe: 1.6, rohr: 0.3 },
    lv: { kurztext: "Grundofen / Kachelofen gesetzt", einheit: "St", din276: "421", ep_netto: 14000 } },
].map((v) => /** @type {ObjektVorlage} */ (Object.freeze({ ...v, herkunft: "grundbestand", basiert_auf: null }))));

/**
 * Fingerprint of an object: art + its sheet dimensions (rounded to mm), independent of title and price. Two templates with the same
 * fingerprint describe the same object. A gate width of 0 (the empty field of the form) is a fence without a gate, like a missing one.
 * @param {{art: string, parameter?: Record<string, any>}} v
 * @returns {string}
 */
export function fingerabdruck(v) {
  const p = v?.parameter || {};
  const teile = Object.keys(p).filter((k) => k !== "torBreite" || Number(p[k]) !== 0).sort().map((k) => `${k}=${typeof p[k] === "number" ? Math.round(p[k] * 1000) / 1000 : String(p[k])}`);
  return `${v?.art || "?"}|${teile.join(";")}`;
}

/**
 * The base template with the same dimensions AND the same price as a record (a record without a price counts as the same).
 * @param {any} r @returns {ObjektVorlage|undefined}
 */
const imGrundbestand = (r) => {
  const fa = fingerabdruck(r), ep = r?.lv?.ep_netto;
  return GRUNDBESTAND.find((v) => fingerabdruck(v) === fa && (typeof ep !== "number" || !Number.isFinite(ep) || ep === v.lv.ep_netto));
};

/**
 * What storing a derived template means: a new record, or the change of the office template that already has these dimensions — so a
 * second price for the same object never becomes a record nobody sees (finding BIB-8). The changed record keeps its key and its origin,
 * and its title too when the derivation left the title of its origin as it was. The caller asks before it overwrites `vorhanden`.
 * @template {{schluessel: string, art: string, titel: string, parameter: Record<string, any>, lv: any, basiert_auf?: string|null}} T
 * @param {any[]|null|undefined} zeilen stored ObjektVorlage records with scope "buero" @param {T} rec from neueBueroVorlage()
 * @returns {{id: string|null, rec: T, vorhanden: {titel: string, ep_netto: number}|null}} id = record to update, null = create;
 *   vorhanden = title and price the update would overwrite
 * @throws {Error} plain German text (= i18n key) when the base stock already has this object with this price
 */
export function vorlageSpeichern(zeilen, rec) {
  if (imGrundbestand(rec)) throw new Error("Nichts gespeichert: Diese Maße mit diesem Preis stehen schon im Grundbestand.");
  const fa = fingerabdruck(rec);
  const { vorlagen } = objektVorlagen(zeilen || []);
  const da = vorlagen.find((v) => v.herkunft === "buero" && v.id && fingerabdruck(v) === fa);
  if (!da) return { id: null, rec, vorhanden: null };
  const von = vorlagen.find((v) => `${v.schluessel}@${v.version}` === rec.basiert_auf);
  return {
    id: String(da.id), vorhanden: { titel: da.titel, ep_netto: da.lv?.ep_netto },
    rec: { ...rec, schluessel: da.schluessel, basiert_auf: da.basiert_auf, titel: von && rec.titel === von.titel ? da.titel : rec.titel },
  };
}

/**
 * The LV short text of a template with the dimensions of its parameters. Only the fences carry a dimension in the text ("… H 1,20 m
 * mit Einfahrtstor"): height and gate are rewritten; every other text stays, the savings blocks find LV items by it. Runs when a
 * template is derived AND when office rows are read, so rows stored with the text of their origin are right too (finding BIB-1).
 * @param {string} kurztext @param {{art: string, parameter?: Record<string, any>}} v dimensions in metres
 * @returns {string}
 */
export function kurztextMitMassen(kurztext, v) {
  const teile = /^(.*\bH )\d+,\d+( m)(?: mit (?:Einfahrtstor|Tor))?$/.exec(String(kurztext ?? ""));
  const hoehe = Number(v?.parameter?.hoehe), tor = Number(v?.parameter?.torBreite) || 0;
  if (v?.art !== "zaun" || !teile || !(hoehe > 0)) return kurztext;
  // 1.5 m: from there a double-leaf entrance gate, as in bauteilZeichnung.beschreibung()
  return `${teile[1]}${hoehe.toFixed(2).replace(".", ",")}${teile[2]}${tor > 1.5 ? " mit Einfahrtstor" : tor > 0 ? " mit Tor" : ""}`;
}

/**
 * Base stock plus office templates, sorted by art and title. Office rows that are malformed, cover a base key, repeat the fingerprint
 * of an earlier office template or repeat a base object with its price are left out and reported (with their record id).
 * @param {any[]} [buero] ObjektVorlage records with scope "buero"
 * @returns {{vorlagen: ObjektVorlage[], verworfen: Array<{schluessel: string, grund: string, id?: string}>}}
 */
export function objektVorlagen(buero = []) {
  /** @type {ObjektVorlage[]} */
  const alle = [...GRUNDBESTAND];
  const schluessel = new Set(alle.map((v) => v.schluessel));
  const abdruecke = new Set();
  /** @type {Array<{schluessel: string, grund: string, id?: string}>} */
  const verworfen = [];
  for (const r of Array.isArray(buero) ? buero : []) {
    const s = String(r?.schluessel || "");
    const id = r?.id ? { id: String(r.id) } : {};
    if (!/^[a-z0-9-]+$/.test(s) || !OBJEKT_ARTEN.includes(r?.art) || !r?.parameter || typeof r.parameter !== "object") {
      verworfen.push({ schluessel: s || "?", grund: "unvollständig", ...id }); continue;
    }
    if (schluessel.has(s)) { verworfen.push({ schluessel: s, grund: "Schlüssel schon vergeben", ...id }); continue; }
    const fa = fingerabdruck(r);
    if (abdruecke.has(fa) || imGrundbestand(r)) { verworfen.push({ schluessel: s, grund: "gleiches Objekt schon vorhanden", ...id }); continue; }
    schluessel.add(s); abdruecke.add(fa);
    alle.push({ ...r, ...(r.lv ? { lv: { ...r.lv, kurztext: kurztextMitMassen(r.lv.kurztext, r) } } : {}), version: Number(r.version) || 1, herkunft: "buero", basiert_auf: r.basiert_auf || null });
  }
  alle.sort((a, b) => a.art.localeCompare(b.art) || a.titel.localeCompare(b.titel, "de"));
  return { vorlagen: alle, verworfen };
}

/**
 * The record of a new office template derived from another one (changed dimensions / title / price). The key gets a short suffix from
 * the fingerprint, so the same derivation always gives the same key.
 * @param {ObjektVorlage} von the template derived from
 * @param {{titel?: string, parameter?: Record<string, number|boolean>, ep_netto?: number}} aenderung
 * @returns {Omit<ObjektVorlage, "id"|"herkunft"> & {scope: "buero"}}
 */
export function neueBueroVorlage(von, aenderung) {
  const parameter = { ...von.parameter, ...(aenderung.parameter || {}) };
  const fa = fingerabdruck({ art: von.art, parameter });
  let h = 0;
  for (const c of fa) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return {
    scope: "buero", schluessel: `${von.schluessel.replace(/-[0-9a-z]{6}$/, "")}-${h.toString(36).padStart(6, "0").slice(-6)}`, version: 1,
    art: von.art, titel: aenderung.titel || von.titel, parameter,
    lv: { ...von.lv, kurztext: kurztextMitMassen(von.lv.kurztext, { art: von.art, parameter }), ep_netto: Number.isFinite(aenderung.ep_netto) ? /** @type {number} */ (aenderung.ep_netto) : von.lv.ep_netto },
    basiert_auf: `${von.schluessel}@${von.version}`,
  };
}

/**
 * The template as `blatt` of a savings building block (kostenseite.blattFuerBaustein reads {art, titel, ...parameters}).
 * @param {ObjektVorlage} v
 * @returns {Record<string, any>}
 */
export function vorlageAlsBlatt(v) {
  return { art: v.art, titel: v.titel, ...v.parameter, vorlage: `${v.schluessel}@${v.version}` };
}

/**
 * SVG of the template's iso sheet (preview), with the template price net.
 * @param {ObjektVorlage} v
 * @returns {string} SVG markup, empty for an unknown art
 */
export function vorlageSvg(v) {
  const p = /** @type {any} */ ({ titel: v.titel, preis: v.lv?.ep_netto ?? null, zeilen: [`${v.lv?.kurztext || ""} · ${v.lv?.einheit || ""} · netto`], ...v.parameter });
  if (v.art === "schrank") return schrankBlatt(p);
  if (v.art === "carport") return carportBlatt(p);
  if (v.art === "zaun") return zaunBlatt(p);
  if (v.art === "ofen") return ofenBlatt(p);
  return "";
}
