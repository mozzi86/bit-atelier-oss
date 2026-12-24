// mcp-fach.mjs — domain tools of the MCP server (tools/mcp-server.mjs): bill of quantities (LV), building model fields,
// project files (.bitproj) and the building pit. Replaces ad-hoc scripts against the REST API with
// fixed, previewed calls that every session on every computer of the operator can use.
//
// Same convention as every other tool (tools/mcp-konvention.mjs): `lesen` tools change nothing; every writing tool is
// `vorschau-dann-ausfuehren` — without `ausfuehren: true` it answers a preview (what would change, vorher/nachher, problems,
// the `stand`) and writes nothing; with `ausfuehren: true` plus the `stand` of that preview it writes, and a stand that moved in
// between answers "nicht übernommen: inzwischen geändert". Nothing here deletes: positions only in the app are listed, never
// removed (delete_record moves single records into the recycle bin, with its own preview).
//
// The tools talk to the local API only (the `api` function injected by the server: BIT_API_URL, loopback by default). The pit
// is computed here with the app's own kernel (@core massing/baugrube.js, loaded lazily from packages/ by relative path, so the
// server still starts in a copy without packages/ — only baugrube_berechnen then reports that the kernel is missing).
//
// In:  fachWerkzeuge(ctx) with the server's request helpers, error classes and shared schemas.
// Out: the tool definitions (same shape as WERKZEUGE in mcp-server.mjs), plus pure helpers exported for the unit tests:
//      lvVergleichen, lvStand, lvSortieren, modellUebersicht, feldSchreibbar, feldZusammenfuehren.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { URLSearchParams } from 'node:url';

/** Fields of an LVPosition a caller may send (the match key oz + trade included). Everything else is named as a problem. */
export const LV_FELDER = Object.freeze(['oz', 'trade', 'title', 'short_text', 'long_text', 'quantity', 'unit', 'unit_price', 'din276', 'ust_satz',
  'mengen_modus', 'handeingabe_grund', 'preis_herkunft']);
/** LV fields compared and written as numbers. quantity in the position's unit, unit_price in euro net, ust_satz as a fraction (0.19). */
const LV_ZAHLEN = Object.freeze(['quantity', 'unit_price', 'ust_satz']);
/** Most positions one lv_abgleichen call takes. [ASSUMED] 2000: a single-family house LV has about 100–300 positions. */
export const MAX_LV_POSITIONEN = 2000;
/** Lists of building elements of the model (same as IMPORT_LISTEN of @core bauteil/modellImport.js; this file imports no packages eagerly). */
const BAUTEIL_LISTEN = Object.freeze(['customWalls', 'customColumns', 'customWindows', 'envOpenings', 'customZones', 'customSlabs', 'customRoofs', 'customStairs']);
/** Program fields of the model shown in the summary. */
const PROGRAMM_FELDER = Object.freeze(['storeys', 'storeyHeight', 'untergeschosse', 'dachform', 'dachneigung']);
/** A layer field that is a cache, never a source (fachlayerSchema.js: csg_cache_layer, D-BK-08a) — not writable here. */
const NICHT_SCHREIBBAR = Object.freeze(['csg_cache_layer']);
/** Largest .bitproj file the open preview reads, bytes (unpacked). [ASSUMED] 200 MB, the order of the app's own cap. */
const MAX_DATEI_ENTPACKT = 200 * 1024 * 1024;
/** File ending of a project file (DATEI_ENDUNG of @core api/projektDateiFormat.js). */
const DATEI_ENDUNG = '.bitproj';

/**
 * German texts of the pit's notes (codes of baugrubeBerechnen → `hinweise`), the same sentences the tab "Baugrube" shows
 * (packages/nova-designer/src/components/BaugrubePanel.jsx HINWEIS_TEXT; a unit test compares both).
 */
export const BAUGRUBE_HINWEIS_TEXT = Object.freeze({
  hang: 'Hanglage: geneigtes Gelände ist nach DIN 4124 ein störender Einfluss – Standsicherheit der Böschung nachweisen (Baugrundgutachter).',
  tiefe_ueber_5m: 'Böschungshöhe über 5 m: Böschungswinkel ohne Nachweis nach DIN 4124 nicht zulässig.',
  winkel_nur_fels: 'Böschung steiler als 60° nur im Fels (DIN 4124: 80°) – die Bodenschicht darüber braucht 45° bzw. 60°.',
  eigen_bindig: 'Verfüllung mit eigenem bindigem Boden: schwer verdichtbar, vor der Perimeterdämmung nur nach Freigabe des Gutachters.',
  umriss_box: 'Kein rechteckiger Grundriss: gerechnet mit dem umschreibenden Rechteck (Baugrube eher zu groß).',
});

/** Why baugrube_berechnen cannot compute (codes of baugrubeAusModell → grund), in the words of the tab "Baugrube". */
const GRUND_TEXT = Object.freeze({
  kein_modell: 'Das Projekt hat noch kein Gebäudemodell.',
  kein_umriss: 'Das Gebäudemodell hat keinen Grundriss (footprintM) — ohne Umriss keine Baugrube.',
  kein_keller: 'Das Gebäudemodell hat kein Untergeschoss – eine Baugrube entsteht erst mit Keller.',
  kein_gelaende: 'Für die Baugrube fehlt das Bestandsgelände: im BIM-Studio die Geländehöhen je Gebäudeecke eintragen (gelaende_layer) oder im Massing-Studio ein Gelände aufnehmen.',
});

// --- Pure helpers (unit-tested) ---------------------------------------------------------------------------------------

/** @param {unknown} v @returns {string} trimmed text; null/undefined → '' */
const text = (v) => (v == null ? '' : String(v).trim());

/**
 * A number from a number or a numeric text (decimal comma allowed); NaN when not a number. '' and null are null (= no value).
 * @param {unknown} v @returns {number|null}
 */
function zahl(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Number(v.trim().replace(',', '.'));
  return NaN;
}

/**
 * Whether a stored and a sent value of an LV field are the same (numbers compared as numbers, texts trimmed, empty = empty).
 * @param {string} feld @param {unknown} a stored @param {unknown} b sent (already normalised)
 * @returns {boolean}
 */
function lvGleich(feld, a, b) {
  if (LV_ZAHLEN.includes(feld)) {
    const x = zahl(a), y = zahl(b);
    if (x == null || y == null) return x == null && y == null;
    return Math.abs(x - y) < 1e-9;
  }
  return text(a) === text(b);
}

/**
 * LV positions in reading order: by OZ with numeric parts compared as numbers ("2.10" after "2.9"), then trade.
 * @template {{oz?: any, trade?: any}} T @param {T[]} liste @returns {T[]} a new sorted array
 */
export function lvSortieren(liste) {
  return [...liste].sort((a, b) => text(a.oz).localeCompare(text(b.oz), 'de', { numeric: true }) || text(a.trade).localeCompare(text(b.trade), 'de'));
}

/**
 * Fingerprint of a project's LV: every position id with its updated_date. Any write, create or delete in between changes it.
 * @param {Array<{id?: any, updated_date?: any}>} liste the project's LVPosition records
 * @returns {string} 16 hex digits
 */
export function lvStand(liste) {
  const paare = liste.map((r) => `${text(r.id)}@${text(r.updated_date)}`).sort();
  return crypto.createHash('sha256').update(paare.join('\n')).digest('hex').slice(0, 16);
}

/**
 * One sent position, checked: known fields only, numbers parsed, ust_satz as a fraction.
 * @param {any} roh @param {number} i index in the sent list (for the problem texts)
 * @returns {{daten: Record<string, any>, probleme: Array<{art: string, position: number, feld?: string, text: string, blockiert: boolean}>}}
 */
function lvPositionPruefen(roh, i) {
  /** @type {Array<{art: string, position: number, feld?: string, text: string, blockiert: boolean}>} */
  const probleme = [];
  /** @type {Record<string, any>} */
  const daten = {};
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) {
    probleme.push({ art: 'ungueltig', position: i, text: `Position ${i + 1}: ein Objekt erwartet ({oz, trade, …}).`, blockiert: true });
    return { daten, probleme };
  }
  for (const [feld, wert] of Object.entries(roh)) {
    if (!LV_FELDER.includes(feld)) {
      probleme.push({ art: 'unbekanntes_feld', position: i, feld, text: `Position ${i + 1}: Feld „${feld}“ gibt es in LVPosition hier nicht — wird nicht gesendet (erlaubt: ${LV_FELDER.join(', ')}).`, blockiert: false });
      continue;
    }
    if (LV_ZAHLEN.includes(feld)) {
      const n = zahl(wert);
      if (n == null) { daten[feld] = null; continue; }
      if (!Number.isFinite(n)) {
        probleme.push({ art: 'zahl', position: i, feld, text: `Position ${i + 1} (${text(roh.oz)}): ${feld} „${String(wert)}“ ist keine Zahl.`, blockiert: true });
        continue;
      }
      if (feld === 'ust_satz' && (n < 0 || n > 1)) {
        probleme.push({ art: 'ust_satz', position: i, feld, text: `Position ${i + 1} (${text(roh.oz)}): ust_satz ${n} — als Anteil angeben (0.19 für 19 %, 0.07 für 7 %).`, blockiert: true });
        continue;
      }
      daten[feld] = n;
    } else {
      daten[feld] = wert == null ? null : String(wert);
    }
  }
  if (!text(daten.oz)) probleme.push({ art: 'oz_fehlt', position: i, text: `Position ${i + 1}: oz fehlt — Positionen werden über oz und trade zugeordnet.`, blockiert: true });
  if (!text(daten.trade)) probleme.push({ art: 'trade_fehlt', position: i, text: `Position ${i + 1} (${text(daten.oz)}): trade (Gewerk) fehlt — Positionen werden über oz und trade zugeordnet.`, blockiert: true });
  return { daten, probleme };
}

/**
 * Compares sent LV positions with the stored ones of one project. Match: first oz + trade exactly; then oz alone when it is
 * unique on both sides among the rows still unmatched (a trade renamed). Only the fields a position sends are compared and
 * written — a field left out stays as stored. A new position without short_text gets its title as short_text (and vice versa);
 * a changed title also moves short_text when both were the same before (the app shows short_text in lists).
 * @param {Array<Record<string, any>>} app stored LVPosition records of the project
 * @param {unknown[]} eingabe sent positions
 * @returns {{neu: Array<{oz: string, trade: string, daten: Record<string, any>}>,
 *   aendern: Array<{id: string, oz: string, trade: string, felder: Record<string, {vorher: any, nachher: any}>, patch: Record<string, any>, stand: string|null}>,
 *   gleich: number, nur_app: Array<{id: string, oz: string, trade: string, title: string}>,
 *   probleme: Array<{art: string, position?: number, feld?: string, text: string, blockiert: boolean}>}}
 */
export function lvVergleichen(app, eingabe) {
  /** @type {Array<{art: string, position?: number, feld?: string, text: string, blockiert: boolean}>} */
  const probleme = [];
  const geprueft = eingabe.map((roh, i) => {
    const g = lvPositionPruefen(roh, i);
    probleme.push(...g.probleme);
    return { i, daten: g.daten, ok: !g.probleme.some((p) => p.blockiert) };
  });
  const schluessel = (/** @type {any} */ r) => `${text(r.oz)}\u0000${text(r.trade)}`;
  const gesehen = new Map();
  for (const g of geprueft) {
    if (!g.ok) continue;
    const k = schluessel(g.daten);
    if (gesehen.has(k)) {
      probleme.push({ art: 'doppelt', position: g.i, text: `Position ${g.i + 1}: oz ${text(g.daten.oz)} / ${text(g.daten.trade)} steht schon an Stelle ${gesehen.get(k) + 1} — jede Position nur einmal senden.`, blockiert: true });
      g.ok = false;
    } else gesehen.set(k, g.i);
  }
  const gueltig = geprueft.filter((g) => g.ok);
  const frei = new Set(app.map((r) => r.id));
  /** @type {Map<number, Record<string, any>>} index of the sent position → stored record */
  const zu = new Map();
  for (const g of gueltig) {
    const a = app.find((r) => frei.has(r.id) && text(r.oz) === text(g.daten.oz) && text(r.trade) === text(g.daten.trade));
    if (a) { zu.set(g.i, a); frei.delete(a.id); }
  }
  for (const g of gueltig) {
    if (zu.has(g.i)) continue;
    const kandidaten = app.filter((r) => frei.has(r.id) && text(r.oz) === text(g.daten.oz));
    const gleicheOz = gueltig.filter((x) => !zu.has(x.i) && text(x.daten.oz) === text(g.daten.oz));
    if (kandidaten.length === 1 && gleicheOz.length === 1) { zu.set(g.i, kandidaten[0]); frei.delete(kandidaten[0].id); }
  }

  const neu = [];
  const aendern = [];
  let gleich = 0;
  for (const g of gueltig) {
    const a = zu.get(g.i);
    const d = { ...g.daten };
    if (!a) {
      if (!text(d.title) && !text(d.short_text)) {
        probleme.push({ art: 'text_fehlt', position: g.i, text: `Position ${g.i + 1} (${text(d.oz)} / ${text(d.trade)}) ist neu, hat aber weder title noch short_text.`, blockiert: true });
        continue;
      }
      if (d.short_text === undefined && d.title !== undefined) d.short_text = d.title;
      if (d.title === undefined && d.short_text !== undefined) d.title = d.short_text;
      neu.push({ oz: text(d.oz), trade: text(d.trade), daten: d });
      continue;
    }
    if (d.title !== undefined && d.short_text === undefined && text(a.short_text) === text(a.title)) d.short_text = d.title;
    /** @type {Record<string, {vorher: any, nachher: any}>} */
    const felder = {};
    for (const [feld, wert] of Object.entries(d)) {
      if (!lvGleich(feld, a[feld], wert)) felder[feld] = { vorher: a[feld] ?? null, nachher: wert };
    }
    const geaendert = Object.keys(felder);
    if (!geaendert.length) { gleich += 1; continue; }
    aendern.push({ id: String(a.id), oz: text(a.oz), trade: text(a.trade), felder,
      patch: Object.fromEntries(geaendert.map((k) => [k, d[k]])), stand: typeof a.updated_date === 'string' ? a.updated_date : null });
  }
  const nurApp = lvSortieren(app.filter((r) => frei.has(r.id))).map((r) => ({ id: String(r.id), oz: text(r.oz), trade: text(r.trade), title: text(r.title).slice(0, 120) }));
  return { neu, aendern, gleich, nur_app: nurApp, probleme };
}

/**
 * Area of a closed polygon in the x/z plane (shoelace formula), m² for points in metres.
 * @param {Array<{x: number, z: number}>} punkte @returns {number}
 */
function polygonFlaeche(punkte) {
  let s = 0;
  for (let i = 0; i < punkte.length; i += 1) {
    const a = punkte[i], b = punkte[(i + 1) % punkte.length];
    s += Number(a.x) * Number(b.z) - Number(b.x) * Number(a.z);
  }
  return Math.abs(s) / 2;
}

/** @param {number} v @returns {number} rounded to 2 decimals */
const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Whether an agent may write this model field through modell_feld_setzen: the planning layers (`*_layer`) only, never the
 * program fields or element lists (those go through modell_importieren or proposals a person confirms, B-106-10-02) and
 * never the CSG cache.
 * @param {string} feld @returns {boolean}
 */
export function feldSchreibbar(feld) {
  return /^[a-z][a-z0-9_]*_layer$/.test(feld) && !NICHT_SCHREIBBAR.includes(feld);
}

/**
 * The summary of a BimModel record: program (storeys, levels, footprint area), element counts per list, the planning layers
 * with size and schema version, and the names of all other fields.
 * @param {Record<string, any>} m the BimModel record
 * @returns {Record<string, any>}
 */
export function modellUebersicht(m) {
  const fp = Array.isArray(m.footprintM) ? m.footprintM.filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z))) : [];
  const xs = fp.map((p) => Number(p.x)), zs = fp.map((p) => Number(p.z));
  /** @type {Record<string, any>} */
  const programm = Object.fromEntries(PROGRAMM_FELDER.filter((k) => m[k] !== undefined).map((k) => [k, m[k]]));
  if (Array.isArray(m.geschosse)) {
    programm.geschosse = m.geschosse.map((/** @type {any} */ g) => Object.fromEntries(['level', 'hoehe_m', 'kniestock_m', 'name'].filter((k) => g?.[k] !== undefined).map((k) => [k, g[k]])));
  }
  programm.grundriss = fp.length >= 3
    ? { punkte: fp.length, flaeche_m2: r2(polygonFlaeche(fp)), breite_x_m: r2(Math.max(...xs) - Math.min(...xs)), tiefe_z_m: r2(Math.max(...zs) - Math.min(...zs)) }
    : null;
  programm.lage_auf_grundstueck = m.footprintLageM ? 'gesetzt' : 'nicht gesetzt';
  const bauteile = Object.fromEntries(BAUTEIL_LISTEN.map((k) => [k, Array.isArray(m[k]) ? m[k].length : 0]));
  /** @type {Record<string, any>} */
  const fachlayer = {};
  /** @type {Record<string, string>} */
  const weitere = {};
  const verwaltung = new Set(['id', 'created_date', 'updated_date', 'project_id', 'footprintM', 'footprintLageM', 'geschosse', ...PROGRAMM_FELDER, ...BAUTEIL_LISTEN]);
  for (const [k, v] of Object.entries(m)) {
    if (verwaltung.has(k)) continue;
    if (/_layer$/.test(k)) {
      fachlayer[k] = { zeichen: v == null ? 0 : JSON.stringify(v).length, ...(v && typeof v === 'object' && !Array.isArray(v) ? { v: v.v ?? 0, updatedAt: v.updatedAt ?? null } : {}),
        schreibbar: feldSchreibbar(k) };
    } else {
      weitere[k] = Array.isArray(v) ? `Liste (${v.length})` : v === null ? 'null' : typeof v;
    }
  }
  return { id: m.id, project_id: m.project_id, stand: m.updated_date ?? null, programm, bauteile, fachlayer, weitere_felder: weitere };
}

/**
 * The new value of a layer field: `zusammenfuehren` puts the sent keys over the stored object (one level deep), `ersetzen`
 * takes the sent value as it is.
 * @param {any} vorher stored value @param {any} wert sent value @param {'zusammenfuehren'|'ersetzen'} modus
 * @returns {any}
 */
export function feldZusammenfuehren(vorher, wert, modus) {
  if (modus === 'ersetzen') return wert;
  const alt = vorher && typeof vorher === 'object' && !Array.isArray(vorher) ? vorher : {};
  return { ...alt, ...wert };
}

/** @param {any} a @param {any} b @returns {boolean} same JSON */
const gleichJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// --- Lazy kernel imports ----------------------------------------------------------------------------------------------

/**
 * Loads modules of packages/nova-core by path relative to this file. A copy of the MCP server without packages/ still runs;
 * only the tool that needs the kernel answers why it cannot.
 * @param {string} rel path below packages/nova-core/src/
 * @returns {Promise<any>}
 */
async function kern(rel) {
  return paket(`nova-core/src/${rel}`);
}

/**
 * Like kern(), for any module below packages/ (e.g. "nova-ausschreibung/src/lib/lvPruefung.js"); the module must be pure (no aliases).
 * @param {string} rel path below packages/
 * @returns {Promise<any>}
 */
async function paket(rel) {
  try {
    return await import(new URL(`../packages/${rel}`, import.meta.url).href);
  } catch (err) {
    throw new Error(`Rechenkern ${rel} nicht ladbar (${/** @type {Error} */ (err)?.message || err}) — der MCP-Server muss im App-Ordner von BIT-Atelier liegen (tools/ neben packages/).`);
  }
}

// --- Tools ------------------------------------------------------------------------------------------------------------

/**
 * @typedef {object} FachKontext the server's helpers, injected so this file shares its request and error handling
 * @property {(methode: 'GET'|'POST'|'PUT', pfad: string, body?: unknown) => Promise<any>} api request against BIT_API_URL
 * @property {(pfad: string) => Promise<any|null>} apiOderNull GET, 404 → null
 * @property {new (m: string, status?: number|null) => Error} ApiFehler
 * @property {new (m: string) => Error} EingabeFehler
 * @property {new (m: string) => Error} Abgelehnt
 * @property {object} AUSFUEHREN_SCHEMA @property {object} STAND_SCHEMA @property {object} NUR_LESEN
 * @property {string} INZWISCHEN_GEAENDERT
 * @property {(werkzeug: string) => string} standFehltText
 * @property {RegExp} ID_MUSTER @property {RegExp} FELD_MUSTER
 */

/**
 * The domain tools. Order = order in tools/list and in the table of docs/KI-ANBINDUNG.md.
 * @param {FachKontext} k
 * @returns {Array<Record<string, any>>}
 */
export function fachWerkzeuge(k) {
  const { api, apiOderNull, ApiFehler, EingabeFehler, Abgelehnt, AUSFUEHREN_SCHEMA, STAND_SCHEMA, NUR_LESEN, INZWISCHEN_GEAENDERT, standFehltText } = k;
  const SCHREIBT = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

  /** @param {Record<string, any>} args @returns {string} */
  const projektIdAus = (args) => {
    const id = text(args.projekt_id);
    if (!k.ID_MUSTER.test(id)) throw new EingabeFehler(`Ungültige projekt_id ${JSON.stringify(args.projekt_id)} — die id aus list_projects nehmen.`);
    return id;
  };
  /** @param {string} pid @returns {Promise<Record<string, any>>} the project, or a 404 in words */
  const projektLesen = async (pid) => {
    const p = await apiOderNull(`/entities/Project/${encodeURIComponent(pid)}`);
    if (!p) throw new ApiFehler(`Projekt ${pid} nicht gefunden — list_projects zeigt alle.`, 404);
    return p;
  };
  /** @param {string} pid @returns {Promise<Array<Record<string, any>>>} */
  const lvLesen = async (pid) => {
    const alle = await api('GET', `/entities/LVPosition?${new URLSearchParams({ project_id: pid })}`);
    return (Array.isArray(alle) ? alle : []).filter((r) => r.project_id === pid);
  };
  /** @param {string} pid @returns {Promise<{modell: Record<string, any>|null, anzahl: number}>} */
  const modellLesen = async (pid) => {
    const alle = await api('GET', `/entities/BimModel?${new URLSearchParams({ project_id: pid })}`);
    const liste = (Array.isArray(alle) ? alle : []).filter((r) => r.project_id === pid);
    return { modell: liste[0] || null, anzahl: liste.length };
  };
  /** @param {string} pid */
  const modellPflicht = async (pid) => {
    const { modell, anzahl } = await modellLesen(pid);
    if (!modell) throw new ApiFehler(`Projekt ${pid} hat noch kein Gebäudemodell (BimModel) — im BIM-Studio anlegen oder modell_importieren.`, 404);
    return { modell, anzahl };
  };
  /** @param {Record<string, any>} args @returns {string|null} the sent stand */
  const standAus = (args) => (args.stand == null || args.stand === '' ? null : String(args.stand));

  return [
    // --- office knowledge base (Plan 2030 C1) ---
    {
      name: 'wissen_suchen',
      art: 'lesen',
      title: 'Search office knowledge',
      description: 'Beantwortet „Wie haben wir das zuletzt gelöst?“: durchsucht Bürostandards, Schreiben, Protokolle, Bautagebuch, Tickets, Prüfberichte, Durchbrüche, Nachträge und LV-Texte aller Projekte nach einer Frage in Worten und nennt je Treffer Quelle, Projekt, Datum und Textstelle. Nennen Sie die Quelle in der Antwort. NDA-Projekte, Personal und Buchhaltung sind immer ausgenommen. / Full-text search over the office records with sources; NDA projects, HR and accounting are always excluded.',
      inputSchema: {
        type: 'object',
        properties: {
          frage: { type: 'string', description: 'Frage oder Stichworte, z. B. "Abdichtung Attika Holzbau"' },
          projekt_id: { type: 'string', description: 'nur dieses Projekt (Vorgabe: alle)' },
          limit: { type: 'integer', minimum: 1, maximum: 30, description: 'höchstens so viele Treffer (Vorgabe 8)' },
        },
        required: ['frage'],
      },
      annotations: NUR_LESEN,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const frage = text(args.frage);
        if (!frage) throw new EingabeFehler('frage fehlt — z. B. "Abdichtung Attika Holzbau".');
        const { WISSEN_QUELLEN, wissensDokumente, wissenSuchen } = await kern('lib/wissen/bueroWissen.js');
        const pid = args.projekt_id == null || args.projekt_id === '' ? null : projektIdAus(args);
        const projekte = await api('GET', '/entities/Project');
        if (pid) {
          const p = (Array.isArray(projekte) ? projekte : []).find((x) => x.id === pid);
          if (!p) throw new ApiFehler(`Projekt ${pid} nicht gefunden — list_projects zeigt alle.`, 404);
          if (p.nda === true) throw new Abgelehnt('Das Projekt trägt den NDA-Merker — das Büro-Wissen gibt es nicht an Agenten weiter.');
        }
        // A source that cannot be read is named in the answer, never silently counted as "nothing found".
        const nichtLesbar = /** @type {string[]} */ ([]);
        const daten = Object.fromEntries(await Promise.all(WISSEN_QUELLEN.map(async (/** @type {any} */ q) => {
          try { const l = await api('GET', `/entities/${q.entity}`); return [q.entity, Array.isArray(l) ? l : []]; } catch (err) {
            if (!(err instanceof ApiFehler)) throw err;
            nichtLesbar.push(q.art); return [q.entity, []];
          }
        })));
        const alle = wissensDokumente(daten, { projekte, erlaubt: (/** @type {string} */ m) => m !== 'buchhaltung' && m !== 'personal' });
        const dokumente = pid ? alle.filter((/** @type {any} */ d) => d.projekt_id === pid) : alle;
        const nurTitel = dokumente.filter((/** @type {any} */ d) => d.nur_titel).length;
        const datensaetze = wissenSuchen(dokumente, frage, Math.min(30, Math.max(1, Math.trunc(Number(args.limit)) || 8)))
          .map((/** @type {any} */ d) => ({ quelle: d.art, id: d.id, titel: d.titel, projekt: d.projekt || null, projekt_id: d.projekt_id, datum: d.datum || null, auszug: d.auszug, punkte: d.punkte }));
        return { frage, durchsucht: dokumente.length, anzahl: datensaetze.length, ...(nichtLesbar.length ? { nicht_lesbar: nichtLesbar } : {}), ...(nurTitel ? { nur_titel_durchsucht: nurTitel } : {}), datensaetze };
      },
    },
    // --- bill of quantities (LV) ---
    {
      name: 'lv_lesen',
      art: 'lesen',
      title: 'Read bill of quantities',
      description: 'Liest das Leistungsverzeichnis (LVPosition) eines Projekts, nach OZ sortiert: id, oz, Gewerk (trade), Text, Menge, Einheit, Einheitspreis (netto), Gesamt netto, DIN 276, USt-Satz; dazu Summen netto/brutto je Gewerk und gesamt, mehrfach vergebene OZ (doppelte_oz) und der stand für lv_abgleichen. Optional nur ein gewerk, ein oz_praefix, mit_langtext. / Reads the bill of quantities of a project sorted by OZ, with net/gross totals per trade.',
      inputSchema: {
        type: 'object',
        properties: {
          projekt_id: { type: 'string', description: 'id des Projekts (list_projects)' },
          gewerk: { type: 'string', description: 'nur dieses Gewerk (Feld trade, exakter Vergleich)' },
          oz_praefix: { type: 'string', description: 'nur Positionen, deren OZ so beginnt, z. B. "012."' },
          mit_langtext: { type: 'boolean', description: 'long_text und handeingabe_grund mitliefern (Vorgabe: nein, die Antwort bleibt kurz)' },
        },
        required: ['projekt_id'],
      },
      annotations: NUR_LESEN,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        await projektLesen(pid);
        const alle = await lvLesen(pid);
        const gewerk = text(args.gewerk), praefix = text(args.oz_praefix);
        const liste = lvSortieren(alle.filter((r) => (!gewerk || text(r.trade) === gewerk) && (!praefix || text(r.oz).startsWith(praefix))));
        /** @type {Map<string, {trade: string, anzahl: number, netto: number, brutto: number}>} */
        const jeGewerk = new Map();
        let netto = 0, brutto = 0;
        const datensaetze = liste.map((r) => {
          const menge = zahl(r.quantity) ?? 0, ep = zahl(r.unit_price) ?? 0, ust = zahl(r.ust_satz) ?? 0;
          const gesamt = Number.isFinite(menge * ep) ? menge * ep : 0;
          const g = jeGewerk.get(text(r.trade)) || { trade: text(r.trade), anzahl: 0, netto: 0, brutto: 0 };
          g.anzahl += 1; g.netto += gesamt; g.brutto += gesamt * (1 + (Number.isFinite(ust) ? ust : 0));
          jeGewerk.set(text(r.trade), g);
          netto += gesamt; brutto += gesamt * (1 + (Number.isFinite(ust) ? ust : 0));
          /** @type {Record<string, any>} */
          const zeile = { id: r.id, oz: r.oz, trade: r.trade, title: r.title, quantity: r.quantity, unit: r.unit, unit_price: r.unit_price,
            gesamt_netto: r2(gesamt), din276: r.din276, ust_satz: r.ust_satz, mengen_modus: r.mengen_modus, preis_herkunft: r.preis_herkunft };
          if (text(r.short_text) && text(r.short_text) !== text(r.title)) zeile.short_text = r.short_text;
          if (args.mit_langtext === true) { zeile.long_text = r.long_text; zeile.handeingabe_grund = r.handeingabe_grund; }
          return Object.fromEntries(Object.entries(zeile).filter(([, v]) => v !== undefined));
        });
        // the AVA check rule of the LV table: an OZ used twice (same trade) or in several trades — over the whole LV, not the filter
        const { doppelteOz } = await paket('nova-ausschreibung/src/lib/lvPruefung.js');
        const doppelt = doppelteOz(alle).map((/** @type {any} */ g) => ({ oz: g.oz, anzahl: g.anzahl, gewerke: g.gewerke, gleiches_gewerk: g.gleichesGewerk }));
        return {
          projekt_id: pid, gesamt: alle.length, anzahl: datensaetze.length, stand: lvStand(alle),
          ...(doppelt.length ? { doppelte_oz: doppelt, hinweis_oz: 'OZ mehrfach vergeben — umnummerieren entscheidet die Person (gleiches_gewerk: true ist der stärkere Fehler).' } : {}),
          summe_netto_eur: r2(netto), summe_brutto_eur: r2(brutto),
          je_gewerk: [...jeGewerk.values()].map((g) => ({ ...g, netto: r2(g.netto), brutto: r2(g.brutto) })),
          datensaetze,
        };
      },
    },
    {
      name: 'lv_abgleichen',
      art: 'vorschau-dann-ausfuehren',
      title: 'Sync bill of quantities',
      description: 'Gleicht LV-Positionen eines Projekts ab (nur mit Schreibrecht): zugeordnet über oz + trade (Gewerk), sonst über oz allein, wenn sie auf beiden Seiten eindeutig ist. Nur die gesendeten Felder werden verglichen und geschrieben (oz, trade, title, short_text, long_text, quantity, unit, unit_price in € netto, din276, ust_satz als Anteil 0.19, mengen_modus, handeingabe_grund, preis_herkunft). Ohne ausfuehren nur VORSCHAU: neu, aendern (Feld vorher → nachher), gleich, Zahl der Positionen nur in der App (mit vollstaendig: true auch die Liste — gelöscht wird NIE), probleme, stand. Mit ausfuehren: true und dem stand der Vorschau wird geschrieben; hat sich das LV inzwischen geändert, „nicht übernommen“. / Syncs LV positions of a project by oz + trade (write permission only). Without ausfuehren only a preview; ausfuehren: true plus the stand writes. Never deletes.',
      inputSchema: {
        type: 'object',
        properties: {
          projekt_id: { type: 'string', description: 'id des Projekts (list_projects)' },
          positionen: { type: 'array', maxItems: MAX_LV_POSITIONEN, items: { type: 'object' }, description: 'Positionen [{oz, trade, title?, quantity?, unit?, unit_price?, din276?, ust_satz?, …}]; nicht genannte Felder bleiben' },
          vollstaendig: { type: 'boolean', description: 'true: positionen ist das ganze LV — dann listet die Vorschau auch die Positionen nur in der App (nur_app); sonst nur deren Anzahl' },
          ausfuehren: AUSFUEHREN_SCHEMA,
          stand: { type: 'string', description: 'stand aus der Vorschau (Fingerabdruck des LV); beim Ausführen Pflicht' },
        },
        required: ['projekt_id', 'positionen'],
      },
      annotations: SCHREIBT,
      schreibt: true,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        if (!Array.isArray(args.positionen) || !args.positionen.length) throw new EingabeFehler('positionen muss eine nicht leere Liste sein ([{oz, trade, …}]).');
        if (args.positionen.length > MAX_LV_POSITIONEN) throw new EingabeFehler(`Höchstens ${MAX_LV_POSITIONEN} Positionen je Aufruf.`);
        await projektLesen(pid);
        const app = await lvLesen(pid);
        const stand = lvStand(app);
        const v = lvVergleichen(app, args.positionen);
        const blockiert = v.probleme.filter((p) => p.blockiert);
        const zusammen = { neu: v.neu.length, aendern: v.aendern.length, gleich: v.gleich, nur_app: v.nur_app.length, probleme: v.probleme.length };
        const ansicht = {
          neu: v.neu.map((n) => ({ oz: n.oz, trade: n.trade, daten: n.daten })),
          aendern: v.aendern.map((a) => ({ id: a.id, oz: a.oz, trade: a.trade, felder: a.felder })),
          // a partial sync (a few positions) would list every other position here — only a full LV names them
          ...(args.vollstaendig === true ? { nur_app: v.nur_app } : {}),
        };
        if (args.ausfuehren !== true) {
          const etwas = v.neu.length + v.aendern.length > 0;
          return {
            vorschau: true, projekt_id: pid, zusammenfassung: zusammen, ...ansicht, probleme: v.probleme, stand,
            hinweis_nur_app: v.nur_app.length && args.vollstaendig === true ? 'Positionen nur in der App bleiben unverändert; entfernen nur einzeln mit delete_record (Papierkorb, eigene Vorschau).' : undefined,
            naechster_schritt: blockiert.length
              ? { hinweis: 'Erst die blockierenden Probleme beheben (blockiert: true) und erneut prüfen — ausgeführt wird nur ein fehlerfreier Abgleich.' }
              : etwas
                ? { werkzeug: 'lv_abgleichen', argumente: { projekt_id: pid, positionen: '(dieselbe Liste)', ausfuehren: true, stand },
                  hinweis: 'Der Person neu/ändern zeigen; dann mit ausfuehren: true und diesem stand aufrufen.' }
                : null,
          };
        }
        const gesehen = standAus(args);
        if (!gesehen) throw new EingabeFehler(standFehltText('lv_abgleichen'));
        if (gesehen !== stand) return { uebernommen: false, projekt_id: pid, grund: INZWISCHEN_GEAENDERT, stand_jetzt: stand };
        if (blockiert.length) return { uebernommen: false, projekt_id: pid, grund: 'nicht übernommen: der Abgleich hat blockierende Probleme', probleme: blockiert };
        if (!v.neu.length && !v.aendern.length) return { uebernommen: false, projekt_id: pid, grund: 'nicht übernommen: keine Änderung — alle Positionen sind schon so gespeichert.' };
        /** @type {Array<Record<string, any>>} */
        const ergebnisse = [];
        for (const a of v.aendern) {
          try {
            const r = await api('PUT', `/entities/LVPosition/${encodeURIComponent(a.id)}${a.stand ? `?${new URLSearchParams({ stand: a.stand })}` : ''}`, a.patch);
            ergebnisse.push({ aktion: 'geändert', id: a.id, oz: a.oz, trade: a.trade, felder: Object.keys(a.patch), stand: r?.updated_date ?? null });
          } catch (err) {
            ergebnisse.push({ aktion: 'fehler', id: a.id, oz: a.oz, trade: a.trade, fehler: err instanceof ApiFehler && /** @type {any} */ (err).status === 409 ? INZWISCHEN_GEAENDERT : /** @type {Error} */ (err).message });
          }
        }
        for (const n of v.neu) {
          try {
            const r = await api('POST', '/entities/LVPosition', { ...n.daten, project_id: pid });
            ergebnisse.push({ aktion: 'angelegt', id: r?.id ?? null, oz: n.oz, trade: n.trade });
          } catch (err) {
            ergebnisse.push({ aktion: 'fehler', oz: n.oz, trade: n.trade, fehler: /** @type {Error} */ (err).message });
          }
        }
        const fehler = ergebnisse.filter((e) => e.aktion === 'fehler').length;
        return {
          uebernommen: fehler === 0, status: fehler ? `teilweise geschrieben: ${fehler} von ${ergebnisse.length} Schritten fehlgeschlagen` : 'geschrieben',
          projekt_id: pid, angelegt: ergebnisse.filter((e) => e.aktion === 'angelegt').length, geaendert: ergebnisse.filter((e) => e.aktion === 'geändert').length,
          fehler, ergebnisse, stand: lvStand(await lvLesen(pid)),
        };
      },
    },
    // --- building model ---
    {
      name: 'modell_lesen',
      art: 'lesen',
      title: 'Read building model summary',
      description: 'Übersicht des Gebäudemodells (BimModel) eines Projekts aus der Datenbank — ohne geöffneten Viewer: Geschosse, Grundriss (Fläche, Breite/Tiefe in m), Bauteile je Liste, Fachlayer (*_layer) mit Größe, Schema-Version und ob schreibbar, weitere Felder, stand. Einzelne Felder liest modell_feld_lesen. / Summary of the stored building model of a project (no open viewer needed).',
      inputSchema: { type: 'object', properties: { projekt_id: { type: 'string', description: 'id des Projekts (list_projects)' } }, required: ['projekt_id'] },
      annotations: NUR_LESEN,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        await projektLesen(pid);
        const { modell, anzahl } = await modellPflicht(pid);
        return { ...modellUebersicht(modell), ...(anzahl > 1 ? { hinweis: `Das Projekt hat ${anzahl} BimModel-Datensätze; gezeigt wird der erste (wie Import und Studio).` } : {}) };
      },
    },
    {
      name: 'modell_feld_lesen',
      art: 'lesen',
      title: 'Read building model field',
      description: 'Liest ein Feld des Gebäudemodells eines Projekts vollständig, z. B. gelaende_layer, baugrube_layer, geschosse, footprintM (Feldnamen aus modell_lesen). / Reads one field of the stored building model.',
      inputSchema: {
        type: 'object',
        properties: { projekt_id: { type: 'string', description: 'id des Projekts' }, feld: { type: 'string', description: 'Feldname, z. B. "baugrube_layer"' } },
        required: ['projekt_id', 'feld'],
      },
      annotations: NUR_LESEN,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        const feld = text(args.feld);
        if (!k.FELD_MUSTER.test(feld)) throw new EingabeFehler(`Ungültiger Feldname ${JSON.stringify(args.feld)}.`);
        const { modell } = await modellPflicht(pid);
        return { projekt_id: pid, bim_model_id: modell.id, feld, vorhanden: feld in modell, wert: modell[feld] ?? null, stand: modell.updated_date ?? null };
      },
    },
    {
      name: 'modell_feld_setzen',
      art: 'vorschau-dann-ausfuehren',
      title: 'Set building model layer field',
      description: 'Setzt EIN Fachlayer-Feld (*_layer, z. B. baugrube_layer, gelaende_layer) des Gebäudemodells (nur mit Schreibrecht). modus zusammenfuehren (Vorgabe): die gesendeten Schlüssel ersetzen die gespeicherten, andere bleiben; ersetzen: der Wert wird ganz übernommen. Programmfelder und Bauteillisten sind gesperrt (dafür modell_importieren oder Vorschläge im Viewer), ebenso csg_cache_layer. Ohne ausfuehren nur VORSCHAU: vorher, nachher, geänderte Schlüssel, probleme, stand (bei baugrube_layer auch die wirksamen Parameter). Mit ausfuehren: true und dem stand wird geschrieben; offene Studios bekommen die Änderung. / Sets one planning layer field (*_layer) of the building model (write permission only). Without ausfuehren only a preview; ausfuehren: true plus the stand writes.',
      inputSchema: {
        type: 'object',
        properties: {
          projekt_id: { type: 'string', description: 'id des Projekts' },
          feld: { type: 'string', description: 'Fachlayer-Feld, z. B. "baugrube_layer"' },
          wert: { description: 'Neuer Wert; bei zusammenfuehren ein Objekt, z. B. {"boeschung_grad": 45}' },
          modus: { type: 'string', enum: ['zusammenfuehren', 'ersetzen'], description: 'zusammenfuehren (Vorgabe) oder ersetzen' },
          ausfuehren: AUSFUEHREN_SCHEMA,
          stand: STAND_SCHEMA,
        },
        required: ['projekt_id', 'feld', 'wert'],
      },
      annotations: SCHREIBT,
      schreibt: true,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        const feld = text(args.feld);
        if (!k.FELD_MUSTER.test(feld)) throw new EingabeFehler(`Ungültiger Feldname ${JSON.stringify(args.feld)}.`);
        if (!feldSchreibbar(feld)) {
          throw new Abgelehnt(`${feld} ist über modell_feld_setzen gesperrt: geschrieben werden nur Fachlayer (*_layer, außer csg_cache_layer). Programmfelder und Bauteillisten ändert modell_importieren (mit Probelauf und Sicherung) oder ein Vorschlag im Viewer, den die Person bestätigt (B-106-10-02).`);
        }
        const modus = args.modus == null || args.modus === '' ? 'zusammenfuehren' : String(args.modus);
        if (modus !== 'zusammenfuehren' && modus !== 'ersetzen') throw new EingabeFehler('modus ist zusammenfuehren (Vorgabe) oder ersetzen.');
        if (modus === 'zusammenfuehren' && (!args.wert || typeof args.wert !== 'object' || Array.isArray(args.wert))) {
          throw new EingabeFehler('Bei modus zusammenfuehren muss wert ein Objekt sein, z. B. {"boeschung_grad": 45}; einen anderen Wert mit modus ersetzen.');
        }
        const { modell } = await modellPflicht(pid);
        const vorher = modell[feld] ?? null;
        const schema = await kern('lib/fachlayerSchema.js');
        const nachher = feldZusammenfuehren(vorher, args.wert, modus);
        const ohneStempel = (/** @type {any} */ x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([kk]) => kk !== 'updatedAt')) : x);
        const geaendert = nachher && typeof nachher === 'object' && !Array.isArray(nachher)
          ? [...new Set([...Object.keys(nachher), ...Object.keys(vorher && typeof vorher === 'object' ? vorher : {})])].filter((kk) => !gleichJson(vorher?.[kk], nachher[kk]))
          : (gleichJson(vorher, nachher) ? [] : [feld]);
        const stand = typeof modell.updated_date === 'string' ? modell.updated_date : null;
        /** @type {Array<{art: string, text: string}>} */
        const probleme = [];
        if (!schema.istFachlayer(feld) && !(feld in modell)) probleme.push({ art: 'neues_feld', text: `${feld} ist kein bekannter Fachlayer und im Modell noch nicht vorhanden — Schreibweise prüfen (modell_lesen); sonst entsteht ein neues Feld.` });
        if (schema.istFachlayer(feld) && vorher && Number(vorher.v) > schema.LAYER_VERSION[feld]) probleme.push({ art: 'zu_neu', text: `${feld} wurde von einer neueren BIT-Atelier-Fassung geschrieben (v ${vorher.v}) — nicht überschreiben, App aktualisieren.` });
        if (!geaendert.length) probleme.push({ art: 'keine_aenderung', text: 'Der Wert ist schon so gespeichert — nichts zu ändern.' });
        /** @type {Record<string, any>} */
        const zusatz = {};
        if (feld === 'baugrube_layer' && nachher && typeof nachher === 'object') {
          const { baugrubeParameter } = await kern('lib/massing/baugrube.js');
          const wirksam = baugrubeParameter(nachher);
          const ignoriert = Object.keys(nachher).filter((kk) => !['v', 'updatedAt'].includes(kk) && (!(kk in wirksam) || !gleichJson(/** @type {any} */ (wirksam)[kk], nachher[kk])));
          zusatz.wirksame_parameter = wirksam;
          if (ignoriert.length) probleme.push({ art: 'nicht_wirksam', text: `Diese Schlüssel rechnet die Baugrube nicht so (unbekannt oder außerhalb des Bereichs, dann gilt der Standard): ${ignoriert.join(', ')}.` });
        }
        if (args.ausfuehren !== true) {
          return {
            vorschau: true, projekt_id: pid, bim_model_id: modell.id, feld, modus, vorher, nachher, geaenderte_schluessel: geaendert, probleme, stand, ...zusatz,
            naechster_schritt: geaendert.length && !probleme.some((p) => p.art === 'zu_neu')
              ? { werkzeug: 'modell_feld_setzen', argumente: { projekt_id: pid, feld, wert: '(derselbe Wert)', modus, ausfuehren: true, ...(stand ? { stand } : {}) },
                hinweis: 'Der Person vorher/nachher zeigen; dann mit ausfuehren: true und diesem stand aufrufen.' }
              : null,
          };
        }
        const gesehen = standAus(args);
        if (stand && !gesehen) throw new EingabeFehler(standFehltText('modell_feld_setzen'));
        if (stand && gesehen !== stand) return { uebernommen: false, projekt_id: pid, feld, grund: INZWISCHEN_GEAENDERT, stand_jetzt: stand };
        if (probleme.some((p) => p.art === 'zu_neu')) return { uebernommen: false, projekt_id: pid, feld, grund: 'nicht übernommen: der Layer stammt aus einer neueren Fassung' };
        if (!geaendert.length) return { uebernommen: false, projekt_id: pid, feld, grund: 'nicht übernommen: keine Änderung' };
        // same stamp as the app's own save (useFachlayer → stempelFuerSave): current `v` and `updatedAt` for registered layers
        const senden = schema.stempelFuerSave(feld, ohneStempel(nachher));
        try {
          const r = await api('PUT', `/entities/BimModel/${encodeURIComponent(modell.id)}${gesehen ? `?${new URLSearchParams({ stand: gesehen })}` : ''}`, { [feld]: senden });
          return { uebernommen: true, status: 'geändert', projekt_id: pid, bim_model_id: modell.id, feld, geaenderte_schluessel: geaendert, wert: r?.[feld] ?? senden, stand: r?.updated_date ?? null };
        } catch (err) {
          if (err instanceof ApiFehler && /** @type {any} */ (err).status === 409) return { uebernommen: false, projekt_id: pid, feld, grund: INZWISCHEN_GEAENDERT };
          throw err;
        }
      },
    },
    {
      name: 'baugrube_berechnen',
      art: 'lesen',
      title: 'Compute building pit',
      description: 'Rechnet die Baugrube eines Projekts mit Keller mit dem Rechenkern der App (Reiter „Baugrube“ im Komplex-Designer): Aushub, Mutterboden, Boden, Fels, Fundamente, Verfüllung, Abfuhr lose (m³), Flächen (m²), Tiefen und Höhen (m, bezogen auf ±0,00), Hinweise nach DIN 4124, Terrasse auf Rammpfählen (Streifen m, Pfähle Stk, Pfahllängen m). Grundlage: Grundriss, Untergeschoss und Bestandsgelände aus dem Gebäudemodell, Annahmen aus baugrube_layer. Optional parameter = Was-wäre-wenn (z. B. {"boeschung_grad": 45}), wird NICHT gespeichert. / Computes the building pit (excavation, topsoil, backfill, haulage) with the app\'s kernel; optional what-if parameters are not stored.',
      inputSchema: {
        type: 'object',
        properties: {
          projekt_id: { type: 'string', description: 'id des Projekts' },
          parameter: { type: 'object', description: 'Was-wäre-wenn über den gespeicherten Annahmen, z. B. {"boeschung_grad": 45, "arbeitsraum_m": 1.0}; nicht gespeichert' },
          mit_geometrie: { type: 'boolean', description: 'Böschungsoberkante als Polygon und Terrassen-Pfähle mit Lage (Modellmeter) mitliefern' },
        },
        required: ['projekt_id'],
      },
      annotations: NUR_LESEN,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        if (args.parameter != null && (typeof args.parameter !== 'object' || Array.isArray(args.parameter))) throw new EingabeFehler('parameter muss ein Objekt sein, z. B. {"boeschung_grad": 45}.');
        const { modell } = await modellPflicht(pid);
        const [bg, komplex] = await Promise.all([kern('lib/massing/baugrube.js'), kern('lib/abgleich/komplexAbgleich.js')]);
        const komplexe = await api('GET', `/entities/BuildingComplex?${new URLSearchParams({ project_id: pid })}`);
        const cd = komplex.komplexDatensatzWaehlen((Array.isArray(komplexe) ? komplexe : []).filter((r) => r.project_id === pid)).datensatz;
        const gespeichert = modell.baugrube_layer && typeof modell.baugrube_layer === 'object' ? modell.baugrube_layer : {};
        // the one way from the model to the pit — the same function the tab "Baugrube" and "Gelände 3D" use
        const aus = bg.baugrubeAusModell({ modell, complexData: cd, parameter: { ...gespeichert, ...(args.parameter || {}) } });
        if (aus.grund) throw new ApiFehler(GRUND_TEXT[aus.grund] || `Die Baugrube ließ sich nicht rechnen (${aus.grund}).`);
        const b = aus.ergebnis, ebenen = aus.ebenen, okffKeller = aus.okffKeller_m;
        const wasWaere = args.parameter ? Object.keys(args.parameter).filter((kk) => !gleichJson(/** @type {any} */ (bg.baugrubeParameter(gespeichert))[kk], /** @type {any} */ (b.parameter)[kk])) : [];
        return {
          projekt_id: pid, bim_model_id: modell.id, stand: modell.updated_date ?? null,
          gelaende: { bestand: ebenen.quelleBestand, neu: ebenen.quelleNeu },
          was_waere_wenn: args.parameter ? { geaendert: wasWaere, hinweis: 'Nicht gespeichert — speichern mit modell_feld_setzen (feld baugrube_layer).' } : null,
          parameter: b.parameter,
          hoehen_m: { okff_keller: okffKeller, uk_platte: r2(b.ukPlatte_m), sohle: r2(b.sohle_m), tiefe_max: b.tiefe_max_m },
          flaechen_m2: { baugrube_oben: b.flaeche_oben_m2, randstreifen_oberboden: b.flaeche_rand_m2, mutterbodenmiete: b.miete_flaeche_m2 },
          volumen_m3: b.volumen,
          volumen_hinweis: 'm³ fest, außer *_lose (mit Auflockerungsfaktor); kies = eingebauter Kies bei Verfüllung „kies“.',
          fundamente: b.fundamente,
          // terrace strip footing on driven piles (terrace areas of the exposé surroundings); null without a terrace
          terrasse: aus.terrasse
            ? { streifen_m: aus.terrasse.streifen_m, pfaehle_anzahl: aus.terrasse.anzahl, pfahl_laenge_summe_m: aus.terrasse.pfahl_laenge_summe_m,
              ...(args.mit_geometrie === true ? { linien: aus.terrasse.linien, pfaehle: aus.terrasse.pfaehle } : {}) }
            : null,
          baugrube_sohle_m: b.sohle, gebaeude_box_m: b.box,
          hinweise: b.hinweise.map((/** @type {string} */ h) => ({ code: h, text: /** @type {any} */ (BAUGRUBE_HINWEIS_TEXT)[h] || h })),
          ...(args.mit_geometrie === true ? { oberkante: b.oberkante } : {}),
        };
      },
    },
    // --- project files (.bitproj) ---
    {
      name: 'projektdatei_lesen',
      art: 'lesen',
      title: 'Read project file links',
      description: 'Listet die mit einer Projektdatei (.bitproj, z. B. in einem synchronisierten Projektordner) verknüpften Projekte: projektId, Name, Pfad, zuletzt gespeichert/geladen. Die App gleicht verknüpfte Projekte alle paar Sekunden mit ihrer Datei ab. / Lists projects linked to a .bitproj project file.',
      inputSchema: { type: 'object', properties: {} },
      annotations: NUR_LESEN,
      async ausfuehren() {
        return api('GET', '/projektdatei');
      },
    },
    {
      name: 'projektdatei_verknuepfen',
      art: 'vorschau-dann-ausfuehren',
      title: 'Link project to project file',
      description: 'Verknüpft ein Projekt mit einer NEUEN Projektdatei (.bitproj, nur mit Schreibrecht): die App schreibt die Datei sofort und hält sie danach mit dem Projekt im Abgleich. Eine vorhandene Datei wird nie überschrieben (dafür projektdatei_oeffnen). Ohne ausfuehren nur VORSCHAU (Projekt, Zielpfad, Ordner vorhanden, bisherige Verknüpfung, probleme). / Links a project to a new .bitproj file (write permission only). Without ausfuehren only a preview; never overwrites an existing file.',
      inputSchema: {
        type: 'object',
        properties: {
          projekt_id: { type: 'string', description: 'id des Projekts' },
          pfad: { type: 'string', description: 'absoluter Pfad der neuen Datei, endet auf .bitproj' },
          ausfuehren: AUSFUEHREN_SCHEMA,
        },
        required: ['projekt_id', 'pfad'],
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      schreibt: true,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pid = projektIdAus(args);
        const pfad = text(args.pfad);
        if (!pfad || !path.isAbsolute(pfad)) throw new EingabeFehler('pfad muss ein absoluter Pfad sein, z. B. "C:/Projekte/Musterhaus/Musterhaus.bitproj".');
        const p = await projektLesen(pid);
        const { links = [] } = (await api('GET', '/projektdatei')) || {};
        const bisher = links.find((/** @type {any} */ x) => x.projektId === pid) || null;
        const fremd = links.find((/** @type {any} */ x) => x.projektId !== pid && path.resolve(String(x.pfad)) === path.resolve(pfad)) || null;
        /** @type {Array<{art: string, text: string, blockiert: boolean}>} */
        const probleme = [];
        if (path.extname(pfad).toLowerCase() !== DATEI_ENDUNG) probleme.push({ art: 'endung', text: `Der Dateiname muss auf ${DATEI_ENDUNG} enden.`, blockiert: true });
        if (!fs.existsSync(path.dirname(pfad))) probleme.push({ art: 'ordner_fehlt', text: `Der Ordner ${path.dirname(pfad)} existiert nicht.`, blockiert: true });
        if (fs.existsSync(pfad)) probleme.push({ art: 'datei_vorhanden', text: 'Die Datei gibt es schon — projektdatei_oeffnen übernimmt sie, statt sie zu überschreiben.', blockiert: true });
        if (fremd) probleme.push({ art: 'fremd_verknuepft', text: `Diese Datei ist schon mit Projekt ${fremd.projektId} verknüpft.`, blockiert: true });
        if (bisher) probleme.push({ art: 'schon_verknuepft', text: `Das Projekt ist schon mit ${bisher.pfad} verknüpft; die neue Datei ersetzt diese Verknüpfung (die alte Datei bleibt liegen).`, blockiert: false });
        const blockiert = probleme.some((x) => x.blockiert);
        if (args.ausfuehren !== true) {
          return {
            vorschau: true, projekt_id: pid, projekt_name: p.name ?? null, pfad, bisherige_verknuepfung: bisher, probleme,
            naechster_schritt: blockiert ? null : { werkzeug: 'projektdatei_verknuepfen', argumente: { projekt_id: pid, pfad, ausfuehren: true }, hinweis: 'Der Person Projekt und Zielpfad zeigen; dann mit ausfuehren: true aufrufen.' },
          };
        }
        if (blockiert) return { uebernommen: false, projekt_id: pid, grund: 'nicht übernommen', probleme: probleme.filter((x) => x.blockiert) };
        const r = await api('POST', '/projektdatei/verknuepfen', { projektId: pid, pfad });
        return { uebernommen: true, status: 'verknüpft', ...r };
      },
    },
    {
      name: 'projektdatei_oeffnen',
      art: 'vorschau-dann-ausfuehren',
      title: 'Open project file',
      description: 'Öffnet eine Projektdatei (.bitproj, nur mit Schreibrecht): das Projekt der Datei wird geladen — ein lokales Projekt mit derselben id wird ERSETZT (die App sichert db.json vorher in vor-import/) — und mit der Datei verknüpft. Ohne ausfuehren nur VORSCHAU: Projekt(e) der Datei, Datensätze je Sammlung, Exportdatum, ob das Projekt hier schon existiert und was ersetzt würde. / Opens a .bitproj file (write permission only): its project replaces a local one of the same id and is linked. Without ausfuehren only a preview.',
      inputSchema: {
        type: 'object',
        properties: { pfad: { type: 'string', description: 'absoluter Pfad der .bitproj-Datei' }, ausfuehren: AUSFUEHREN_SCHEMA },
        required: ['pfad'],
      },
      annotations: SCHREIBT,
      schreibt: true,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const pfad = text(args.pfad);
        if (!pfad || !path.isAbsolute(pfad)) throw new EingabeFehler('pfad muss ein absoluter Pfad sein.');
        if (path.extname(pfad).toLowerCase() !== DATEI_ENDUNG) throw new EingabeFehler(`Der Dateiname muss auf ${DATEI_ENDUNG} enden.`);
        let st;
        try { st = fs.statSync(pfad); } catch { throw new ApiFehler(`Datei nicht gefunden: ${pfad}`, 404); }
        if (args.ausfuehren !== true) {
          const format = await kern('api/projektDateiFormat.js');
          const roh = fs.readFileSync(pfad);
          let obj;
          try {
            const bytes = format.istGzip(roh) ? zlib.gunzipSync(roh, { maxOutputLength: MAX_DATEI_ENTPACKT }) : roh;
            obj = await format.parseProjektDatei(bytes);
          } catch (err) {
            throw new ApiFehler(`Die Datei ist keine lesbare Projektdatei: ${/** @type {Error} */ (err)?.message || err}`, 422);
          }
          const projekte = format.projekteIn(obj.daten);
          const hier = [];
          for (const pr of projekte) {
            const lokal = await apiOderNull(`/entities/Project/${encodeURIComponent(pr.id)}`);
            hier.push({ id: pr.id, name: pr.name, lokal_vorhanden: !!lokal, lokal_geaendert: lokal?.updated_date ?? null });
          }
          const { links = [] } = (await api('GET', '/projektdatei')) || {};
          return {
            vorschau: true, pfad, groesse_bytes: st.size, geaendert_am: new Date(st.mtimeMs).toISOString(), datei: format.vorschau(obj), projekte: hier,
            schon_verknuepft: links.filter((/** @type {any} */ x) => path.resolve(String(x.pfad)) === path.resolve(pfad)).map((/** @type {any} */ x) => x.projektId),
            hinweis: hier.some((x) => x.lokal_vorhanden)
              ? 'Ausführen ERSETZT das lokale Projekt mit derselben id durch den Stand der Datei (db.json wird vorher in vor-import/ gesichert).'
              : 'Ausführen legt das Projekt der Datei hier neu an und verknüpft es.',
            naechster_schritt: { werkzeug: 'projektdatei_oeffnen', argumente: { pfad, ausfuehren: true }, hinweis: 'Der Person zeigen, was ersetzt wird; dann mit ausfuehren: true aufrufen.' },
          };
        }
        const r = await api('POST', '/projektdatei/oeffnen', { pfad });
        return { uebernommen: true, status: 'geöffnet und verknüpft', ...r };
      },
    },
    {
      name: 'projektdatei_abgleichen',
      art: 'vorschau-dann-ausfuehren',
      title: 'Sync project files now',
      description: 'Startet sofort einen Abgleich aller verknüpften Projekte mit ihren Dateien (nur mit Schreibrecht; die App macht das sonst alle paar Sekunden selbst): lokal geändert → Datei wird geschrieben; Datei woanders geändert → Projekt wird aus der Datei geladen; beides → die Datei gewinnt, der lokale Stand wird als Konfliktkopie daneben gelegt. Ohne ausfuehren nur VORSCHAU der Verknüpfungen. / Runs one sync pass of all linked project files now (write permission only). Without ausfuehren only a preview of the links.',
      inputSchema: { type: 'object', properties: { ausfuehren: AUSFUEHREN_SCHEMA } },
      annotations: SCHREIBT,
      schreibt: true,
      async ausfuehren(/** @type {Record<string, any>} */ args) {
        const { links = [] } = (await api('GET', '/projektdatei')) || {};
        if (args.ausfuehren !== true) {
          return {
            vorschau: true, links,
            hinweis: 'Je Verknüpfung: lokal geändert → Datei schreiben; Datei geändert → Projekt laden; beides → Datei gewinnt, lokaler Stand als Konfliktkopie neben der Datei.',
            naechster_schritt: links.length ? { werkzeug: 'projektdatei_abgleichen', argumente: { ausfuehren: true } } : null,
          };
        }
        return { uebernommen: true, ...(await api('POST', '/projektdatei/abgleichen', {})) };
      },
    },
  ];
}
